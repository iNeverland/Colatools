use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::fs::{self, File, OpenOptions};
use std::io::{BufRead, BufReader, Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use tauri::ipc::{InvokeBody, Request, Response};
use tauri::{AppHandle, Emitter, Manager, State, WebviewWindow};

use crate::file_export::save_existing_file;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

static COUNTER: AtomicU64 = AtomicU64::new(1);

fn next_id(prefix: &str) -> String {
  let seq = COUNTER.fetch_add(1, Ordering::Relaxed);
  let ts = std::time::SystemTime::now()
    .duration_since(std::time::UNIX_EPOCH)
    .map(|d| d.as_millis())
    .unwrap_or(0);
  format!("{prefix}-{ts}-{seq}")
}

fn new_command(program: &Path) -> Command {
  #[cfg_attr(not(target_os = "windows"), allow(unused_mut))]
  let mut cmd = Command::new(program);
  #[cfg(target_os = "windows")]
  cmd.creation_flags(CREATE_NO_WINDOW);
  cmd
}

fn video_temp_dir() -> PathBuf {
  std::env::temp_dir().join("prism-tools-video")
}

pub fn cleanup_temp_dir_on_startup() {
  let dir = video_temp_dir();
  if dir.exists() {
    let _ = fs::remove_dir_all(&dir);
  }
}

struct ActiveJobHandle {
  child: Arc<Mutex<Option<Child>>>,
  cancelled: Arc<AtomicBool>,
}

#[derive(Default)]
pub struct VideoState {
  uploads: Mutex<HashMap<String, PathBuf>>,
  outputs: Mutex<HashMap<String, PathBuf>>,
  saved_paths: Mutex<HashSet<String>>,
  active_jobs: Mutex<HashMap<String, ActiveJobHandle>>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FfmpegStatus {
  pub available: bool,
  pub ffmpeg_path: Option<String>,
  pub ffprobe_path: Option<String>,
  pub version: Option<String>,
  pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoProgressPayload {
  pub job_id: String,
  pub progress: f64,
  pub speed: Option<String>,
  pub out_time_sec: f64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoCompressResult {
  pub output_id: String,
  pub output_format: String,
  pub output_size: u64,
  pub width: u32,
  pub height: u32,
  pub duration_sec: f64,
  pub input_width: u32,
  pub input_height: u32,
  pub input_codec: Option<String>,
  pub used_remux: bool,
}

#[derive(Debug, Deserialize)]
struct FfprobeOutput {
  streams: Option<Vec<FfprobeStream>>,
  format: Option<FfprobeFormat>,
}

#[derive(Debug, Deserialize)]
struct FfprobeStream {
  codec_type: Option<String>,
  codec_name: Option<String>,
  pix_fmt: Option<String>,
  tags: Option<HashMap<String, String>>,
  disposition: Option<FfprobeDisposition>,
  width: Option<u32>,
  height: Option<u32>,
  duration: Option<String>,
}

#[derive(Debug, Deserialize)]
struct FfprobeDisposition {
  attached_pic: Option<u8>,
}

#[derive(Debug, Deserialize)]
struct FfprobeFormat {
  duration: Option<String>,
}

struct ProbeInfo {
  duration_sec: f64,
  width: u32,
  height: u32,
  video_codec: Option<String>,
  audio_codec: Option<String>,
  has_audio: bool,
  video_alpha: Option<VideoAlpha>,
}

#[derive(Clone, Copy, Default)]
struct VideoAlpha {
  present: bool,
  decoder: Option<&'static str>,
}

fn is_alpha_pixel_format(format: &str) -> bool {
  matches!(format, "argb" | "abgr" | "ayuv" | "vuya" | "uyva" | "ya8" | "pal8")
    || ["yuva", "gbrap", "rgba", "bgra", "ayuv64", "ya16", "yaf"]
      .iter()
      .any(|prefix| format.starts_with(*prefix))
}

fn video_alpha(codec: &str, pixel_format_has_alpha: bool, alpha_mode: bool) -> VideoAlpha {
  // FFmpeg's native VP8/VP9 decoders can report only the color planes of WebM.
  let decoder = match (codec, alpha_mode) {
    ("vp8", true) => Some("libvpx"),
    ("vp9", true) => Some("libvpx-vp9"),
    _ => None,
  };
  VideoAlpha {
    present: pixel_format_has_alpha || decoder.is_some(),
    decoder,
  }
}

fn probe_alpha_with_ffmpeg(ffmpeg_path: &Path, input_path: &Path) -> VideoAlpha {
  // A custom FFmpeg installation may provide the encoder without ffprobe.
  let Ok(output) = new_command(ffmpeg_path)
    .args(["-hide_banner", "-nostdin", "-i"])
    .arg(input_path)
    .output()
  else {
    return VideoAlpha::default();
  };
  let stderr = String::from_utf8_lossy(&output.stderr);
  let mut lines = stderr.lines().map(str::trim);
  let Some(description) = lines.find_map(|line| {
    if line.starts_with("Stream #") && !line.contains("(attached pic)") {
      line
        .split_once(": Video: ")
        .map(|(_, description)| description)
    } else {
      None
    }
  }) else {
    return VideoAlpha::default();
  };
  let mut tokens = description.split(|c: char| !c.is_ascii_alphanumeric());
  let codec = tokens.next().unwrap_or_default();
  let alpha_mode = lines
    .take_while(|line| !line.starts_with("Stream #"))
    .any(|line| {
      line.split_once(':').is_some_and(|(key, value)| {
        key.trim().eq_ignore_ascii_case("alpha_mode") && value.trim() == "1"
      })
    });
  video_alpha(codec, tokens.any(is_alpha_pixel_format), alpha_mode)
}

fn candidate_binaries(bin_name: &str, custom_ffmpeg_path: Option<&str>) -> Vec<PathBuf> {
  let mut list = Vec::new();

  if let Some(custom) = custom_ffmpeg_path.map(str::trim).filter(|s| !s.is_empty()) {
    let custom_path = PathBuf::from(custom);
    if bin_name == "ffmpeg" {
      list.push(custom_path);
    } else if let Some(parent) = custom_path.parent() {
      #[cfg(target_os = "windows")]
      list.push(parent.join(format!("{bin_name}.exe")));
      #[cfg(not(target_os = "windows"))]
      list.push(parent.join(bin_name));
    }
  }

  #[cfg(target_os = "windows")]
  {
    let exe_name = format!("{bin_name}.exe");
    list.push(PathBuf::from(&exe_name));
    if let Ok(local_app_data) = std::env::var("LOCALAPPDATA") {
      let base = PathBuf::from(local_app_data);
      list.push(base.join("Microsoft").join("WinGet").join("Links").join(&exe_name));
      let packages_dir = base.join("Microsoft").join("WinGet").join("Packages");
      if let Ok(entries) = fs::read_dir(&packages_dir) {
        for entry in entries.flatten() {
          let pkg_name = entry.file_name();
          if pkg_name.to_string_lossy().starts_with("Gyan.FFmpeg") {
            if let Ok(sub_entries) = fs::read_dir(entry.path()) {
              for sub in sub_entries.flatten() {
                let candidate = sub.path().join("bin").join(&exe_name);
                if candidate.exists() {
                  list.push(candidate);
                }
              }
            }
          }
        }
      }
    }
    list.push(PathBuf::from(format!(r"C:\ffmpeg\bin\{exe_name}")));
    list.push(PathBuf::from(format!(r"C:\Program Files\ffmpeg\bin\{exe_name}")));
  }

  #[cfg(not(target_os = "windows"))]
  {
    list.push(PathBuf::from(bin_name));
    list.push(PathBuf::from(format!("/opt/homebrew/bin/{bin_name}")));
    list.push(PathBuf::from(format!("/usr/local/bin/{bin_name}")));
    list.push(PathBuf::from(format!("/opt/local/bin/{bin_name}")));
    list.push(PathBuf::from(format!("/usr/bin/{bin_name}")));
  }

  list
}

fn find_working_binary(bin_name: &str, custom_ffmpeg_path: Option<&str>) -> Option<(PathBuf, String)> {
  let mut checked = HashSet::new();
  for candidate in candidate_binaries(bin_name, custom_ffmpeg_path) {
    if !checked.insert(candidate.clone()) {
      continue;
    }
    if candidate.is_absolute() && !candidate.exists() {
      continue;
    }
    if let Ok(output) = new_command(&candidate).arg("-version").output() {
      if output.status.success() {
        let stdout = String::from_utf8_lossy(&output.stdout);
        let first_line = stdout.lines().next().unwrap_or("").trim().to_string();
        return Some((candidate, first_line));
      }
    }
  }
  None
}

fn parse_ffmpeg_version(version_line: &str) -> String {
  if let Some(rest) = version_line.strip_prefix("ffmpeg version ") {
    if let Some(ver) = rest.split_whitespace().next() {
      return ver.to_string();
    }
  }
  version_line.to_string()
}

fn probe_video(ffprobe_path: Option<&Path>, input_path: &Path) -> ProbeInfo {
  let empty = ProbeInfo {
    duration_sec: 0.0,
    width: 0,
    height: 0,
    video_codec: None,
    audio_codec: None,
    has_audio: false,
    video_alpha: None,
  };

  let Some(probe_bin) = ffprobe_path else {
    return empty;
  };

  let Ok(output) = new_command(probe_bin)
    .args([
      "-v",
      "quiet",
      "-print_format",
      "json",
      "-show_format",
      "-show_streams",
    ])
    .arg(input_path)
    .output()
  else {
    return empty;
  };

  if !output.status.success() {
    return empty;
  }

  let parsed = serde_json::from_slice::<FfprobeOutput>(&output.stdout).ok();
  let mut duration_sec = parsed
    .as_ref()
    .and_then(|p| p.format.as_ref())
    .and_then(|f| f.duration.as_deref())
    .and_then(|s| s.parse::<f64>().ok())
    .filter(|d| d.is_finite() && *d > 0.0)
    .unwrap_or(0.0);

  let mut width = 0;
  let mut height = 0;
  let mut video_codec = None;
  let mut audio_codec = None;
  let mut has_audio = false;
  let mut alpha = None;

  if let Some(streams) = parsed.and_then(|p| p.streams) {
    for stream in streams {
      match stream.codec_type.as_deref() {
        Some("video") if video_codec.is_none()
          && stream.disposition.as_ref().and_then(|d| d.attached_pic) != Some(1) =>
        {
          width = stream.width.unwrap_or(0);
          height = stream.height.unwrap_or(0);
          let alpha_mode = stream.tags.as_ref().is_some_and(|tags| {
            tags.iter().any(|(key, value)| {
              key.eq_ignore_ascii_case("alpha_mode") && value == "1"
            })
          });
          if stream.pix_fmt.is_some() || alpha_mode {
            alpha = Some(video_alpha(
              stream.codec_name.as_deref().unwrap_or_default(),
              stream.pix_fmt.as_deref().is_some_and(is_alpha_pixel_format),
              alpha_mode,
            ));
          }
          video_codec = stream.codec_name;
          if duration_sec <= 0.0 {
            if let Some(d) = stream
              .duration
              .as_deref()
              .and_then(|s| s.parse::<f64>().ok())
              .filter(|d| d.is_finite() && *d > 0.0)
            {
              duration_sec = d;
            }
          }
        }
        Some("audio") if !has_audio => {
          has_audio = true;
          audio_codec = stream.codec_name;
        }
        _ => {}
      }
    }
  }

  ProbeInfo {
    duration_sec,
    width,
    height,
    video_codec,
    audio_codec,
    has_audio,
    video_alpha: alpha,
  }
}

fn sanitize_ext(file_name: &str) -> String {
  let ext = Path::new(file_name)
    .extension()
    .and_then(|s| s.to_str())
    .unwrap_or("mp4")
    .chars()
    .filter(|c| c.is_ascii_alphanumeric())
    .collect::<String>()
    .to_lowercase();
  if ext.is_empty() {
    "mp4".to_string()
  } else {
    ext
  }
}

fn run_ffmpeg_with_progress(
  app: &AppHandle,
  job_id: &str,
  ffmpeg_path: &Path,
  ffprobe_path: Option<&Path>,
  args: &[String],
  output_id: &str,
  output_path: &Path,
  input_probe: &ProbeInfo,
  used_remux: bool,
) -> Result<VideoCompressResult, String> {
  let mut cmd = new_command(ffmpeg_path);
  cmd
    .args(args)
    .args(["-progress", "pipe:1", "-nostats"])
    .arg(output_path)
    .stdout(Stdio::piped())
    .stderr(Stdio::piped());

  let mut child = cmd
    .spawn()
    .map_err(|e| format!("启动 FFmpeg 失败: {e}"))?;

  let stdout = child
    .stdout
    .take()
    .ok_or_else(|| "无法读取 FFmpeg 输出进度".to_string())?;
  let stderr = child.stderr.take();

  let stderr_handle = stderr.map(|err_pipe| {
    std::thread::spawn(move || {
      let mut buf = String::new();
      let mut reader = BufReader::new(err_pipe);
      let _ = reader.read_to_string(&mut buf);
      buf
    })
  });

  let child_arc = Arc::new(Mutex::new(Some(child)));
  let cancelled = Arc::new(AtomicBool::new(false));

  {
    let state_ref = app.state::<VideoState>();
    let mut jobs = state_ref
      .active_jobs
      .lock()
      .map_err(|_| "VideoState 锁定失败".to_string())?;
    jobs.insert(
      job_id.to_string(),
      ActiveJobHandle {
        child: Arc::clone(&child_arc),
        cancelled: Arc::clone(&cancelled),
      },
    );
  }

  let reader = BufReader::new(stdout);
  let mut current_speed: Option<String> = None;
  let mut last_out_time_sec = 0.0_f64;

  for line_res in reader.lines() {
    if cancelled.load(Ordering::Relaxed) {
      break;
    }
    let Ok(line) = line_res else {
      break;
    };
    let trimmed = line.trim();
    if let Some(val) = trimmed.strip_prefix("speed=") {
      let s = val.trim();
      if !s.is_empty() && s != "N/A" {
        current_speed = Some(s.to_string());
      }
    } else if let Some(val) = trimmed.strip_prefix("out_time_us=") {
      if let Ok(us) = val.trim().parse::<f64>() {
        if us >= 0.0 {
          last_out_time_sec = us / 1_000_000.0;
          let progress = if input_probe.duration_sec > 0.0 {
            ((last_out_time_sec / input_probe.duration_sec) * 100.0).clamp(0.0, 99.0)
          } else {
            0.0
          };
          let _ = app.emit(
            "video-compress-progress",
            VideoProgressPayload {
              job_id: job_id.to_string(),
              progress,
              speed: current_speed.clone(),
              out_time_sec: last_out_time_sec,
            },
          );
        }
      }
    } else if trimmed == "progress=end" {
      let _ = app.emit(
        "video-compress-progress",
        VideoProgressPayload {
          job_id: job_id.to_string(),
          progress: 100.0,
          speed: current_speed.clone(),
          out_time_sec: last_out_time_sec,
        },
      );
    }
  }

  let status = {
    let mut guard = child_arc
      .lock()
      .map_err(|_| "FFmpeg 进程句柄锁定失败".to_string())?;
    if let Some(mut c) = guard.take() {
      c.wait().map_err(|e| format!("等待 FFmpeg 结束失败: {e}"))?
    } else {
      return Err("任务已取消".to_string());
    }
  };

  {
    let state_ref = app.state::<VideoState>();
    if let Ok(mut jobs) = state_ref.active_jobs.lock() {
      jobs.remove(job_id);
    };
  }

  let stderr_text = stderr_handle
    .and_then(|h| h.join().ok())
    .unwrap_or_default();

  if cancelled.load(Ordering::Relaxed) {
    let _ = fs::remove_file(output_path);
    return Err("任务已取消".to_string());
  }

  if !status.success() {
    let _ = fs::remove_file(output_path);
    let tail: Vec<&str> = stderr_text.lines().rev().take(4).collect();
    let detail = tail.into_iter().rev().collect::<Vec<_>>().join(" | ");
    return Err(if detail.is_empty() {
      format!("FFmpeg 处理失败（退出码 {:?}）", status.code())
    } else {
      format!("FFmpeg 处理失败: {detail}")
    });
  }

  let output_size = fs::metadata(output_path)
    .map(|m| m.len())
    .map_err(|e| format!("读取输出文件大小失败: {e}"))?;

  let out_probe = probe_video(ffprobe_path, output_path);

  Ok(VideoCompressResult {
    output_id: output_id.to_string(),
    output_format: output_path
      .extension()
      .and_then(|ext| ext.to_str())
      .unwrap_or_default()
      .to_string(),
    output_size,
    width: if out_probe.width > 0 { out_probe.width } else { input_probe.width },
    height: if out_probe.height > 0 { out_probe.height } else { input_probe.height },
    duration_sec: if out_probe.duration_sec > 0.0 {
      out_probe.duration_sec
    } else {
      input_probe.duration_sec
    },
    input_width: input_probe.width,
    input_height: input_probe.height,
    input_codec: input_probe.video_codec.clone(),
    used_remux,
  })
}

fn build_ffmpeg_status(custom_ref: Option<&str>, missing_error: &str) -> FfmpegStatus {
  let Some((ffmpeg_path, raw_version)) = find_working_binary("ffmpeg", custom_ref) else {
    return FfmpegStatus {
      available: false,
      ffmpeg_path: None,
      ffprobe_path: None,
      version: None,
      error: Some(missing_error.to_string()),
    };
  };

  let ffprobe_path = find_working_binary("ffprobe", custom_ref).map(|(p, _)| p);
  FfmpegStatus {
    available: true,
    ffmpeg_path: Some(ffmpeg_path.to_string_lossy().to_string()),
    ffprobe_path: ffprobe_path.map(|p| p.to_string_lossy().to_string()),
    version: Some(parse_ffmpeg_version(&raw_version)),
    error: None,
  }
}

#[tauri::command]
pub async fn video_check_ffmpeg(custom_path: Option<String>) -> Result<FfmpegStatus, String> {
  tauri::async_runtime::spawn_blocking(move || {
    build_ffmpeg_status(
      custom_path.as_deref(),
      "未在系统路径中找到可用的 FFmpeg 可执行文件",
    )
  })
  .await
  .map_err(|e| format!("检测 FFmpeg 失败: {e}"))
}

#[cfg(target_os = "macos")]
fn run_silent_ffmpeg_install() -> Result<(), String> {
  let brew_candidates = [
    PathBuf::from("/opt/homebrew/bin/brew"),
    PathBuf::from("/usr/local/bin/brew"),
    PathBuf::from("brew"),
  ];
  let brew_path = brew_candidates
    .into_iter()
    .find(|p| {
      if p.is_absolute() && !p.exists() {
        return false;
      }
      new_command(p).arg("--version").output().map(|o| o.status.success()).unwrap_or(false)
    })
    .ok_or_else(|| "未检测到 Homebrew，无法自动安装 FFmpeg".to_string())?;

  let current_path = std::env::var("PATH").unwrap_or_default();
  let merged_path = if current_path.is_empty() {
    "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin".to_string()
  } else {
    format!("/opt/homebrew/bin:/usr/local/bin:{current_path}")
  };

  let output = new_command(&brew_path)
    .args(["install", "ffmpeg"])
    .env("PATH", merged_path)
    .env("HOMEBREW_NO_AUTO_UPDATE", "1")
    .env("NONINTERACTIVE", "1")
    .stdin(Stdio::null())
    .output()
    .map_err(|e| format!("执行 Homebrew 安装失败: {e}"))?;

  if !output.status.success() {
    let stderr = String::from_utf8_lossy(&output.stderr);
    let detail = stderr.lines().last().unwrap_or("Homebrew 安装失败").trim();
    return Err(format!("自动安装 FFmpeg 失败: {detail}"));
  }
  Ok(())
}

#[cfg(target_os = "windows")]
fn run_silent_ffmpeg_install() -> Result<(), String> {
  let mut candidates = vec![PathBuf::from("winget.exe")];
  if let Ok(local_app_data) = std::env::var("LOCALAPPDATA") {
    candidates.push(
      PathBuf::from(local_app_data)
        .join("Microsoft")
        .join("WindowsApps")
        .join("winget.exe"),
    );
  }

  let winget_path = candidates
    .into_iter()
    .find(|p| {
      if p.is_absolute() && !p.exists() {
        return false;
      }
      new_command(p).arg("--version").output().map(|o| o.status.success()).unwrap_or(false)
    })
    .ok_or_else(|| "未检测到 winget，无法自动安装 FFmpeg".to_string())?;

  let output = new_command(&winget_path)
    .args([
      "install",
      "--id",
      "Gyan.FFmpeg",
      "-e",
      "--accept-package-agreements",
      "--accept-source-agreements",
      "--silent",
    ])
    .stdin(Stdio::null())
    .output()
    .map_err(|e| format!("执行 winget 安装失败: {e}"))?;

  if !output.status.success() {
    let stderr = String::from_utf8_lossy(&output.stderr);
    let stdout = String::from_utf8_lossy(&output.stdout);
    let detail = stderr
      .lines()
      .chain(stdout.lines())
      .rev()
      .find(|l| !l.trim().is_empty())
      .unwrap_or("winget 安装失败")
      .trim();
    return Err(format!("自动安装 FFmpeg 失败: {detail}"));
  }
  Ok(())
}

#[cfg(not(any(target_os = "macos", target_os = "windows")))]
fn run_silent_ffmpeg_install() -> Result<(), String> {
  Err("当前系统不支持自动安装 FFmpeg，请手动安装或指定路径".to_string())
}

#[tauri::command]
pub async fn video_install_ffmpeg() -> Result<FfmpegStatus, String> {
  tauri::async_runtime::spawn_blocking(move || {
    if find_working_binary("ffmpeg", None).is_some() {
      return build_ffmpeg_status(None, "");
    }

    match run_silent_ffmpeg_install() {
      Ok(()) => build_ffmpeg_status(None, "FFmpeg 安装完成但未在系统路径中检测到"),
      Err(err_msg) => FfmpegStatus {
        available: false,
        ffmpeg_path: None,
        ffprobe_path: None,
        version: None,
        error: Some(err_msg),
      },
    }
  })
  .await
  .map_err(|e| format!("自动安装 FFmpeg 失败: {e}"))
}

#[tauri::command]
pub fn video_upload_init(
  state: State<'_, VideoState>,
  file_name: String,
) -> Result<String, String> {
  let dir = video_temp_dir();
  fs::create_dir_all(&dir).map_err(|e| format!("创建临时目录失败: {e}"))?;

  let upload_id = next_id("up");
  let ext = sanitize_ext(&file_name);
  let input_path = dir.join(format!("{upload_id}_in.{ext}"));
  File::create(&input_path).map_err(|e| format!("创建临时视频文件失败: {e}"))?;

  let mut uploads = state
    .uploads
    .lock()
    .map_err(|_| "VideoState 锁定失败".to_string())?;
  uploads.insert(upload_id.clone(), input_path);
  Ok(upload_id)
}

#[tauri::command]
pub fn video_upload_chunk(
  request: Request<'_>,
  state: State<'_, VideoState>,
) -> Result<u64, String> {
  let upload_id = request
    .headers()
    .get("x-upload-id")
    .and_then(|v| v.to_str().ok())
    .map(str::trim)
    .filter(|s| !s.is_empty())
    .ok_or_else(|| "缺少 x-upload-id 请求头".to_string())?
    .to_string();

  let input_path = {
    let uploads = state
      .uploads
      .lock()
      .map_err(|_| "VideoState 锁定失败".to_string())?;
    uploads
      .get(&upload_id)
      .cloned()
      .ok_or_else(|| "找不到对应的临时上传文件".to_string())?
  };

  let bytes = match request.body() {
    InvokeBody::Raw(data) => data.as_slice(),
    InvokeBody::Json(_) => return Err("视频分片必须使用二进制传输".to_string()),
  };

  let mut file = OpenOptions::new()
    .append(true)
    .open(&input_path)
    .map_err(|e| format!("打开临时文件失败: {e}"))?;
  file
    .write_all(bytes)
    .map_err(|e| format!("写入视频分片失败: {e}"))?;

  Ok(file.metadata().map(|m| m.len()).unwrap_or(0))
}

#[tauri::command]
pub async fn video_compress_start(
  app: AppHandle,
  state: State<'_, VideoState>,
  job_id: String,
  upload_id: Option<String>,
  preview_for_output_id: Option<String>,
  preset: String,
  strip_audio: bool,
  custom_ffmpeg_path: Option<String>,
) -> Result<VideoCompressResult, String> {
  let input_path = if let Some(output_id) = &preview_for_output_id {
    state
      .outputs
      .lock()
      .map_err(|_| "VideoState 锁定失败".to_string())?
      .get(output_id)
      .cloned()
      .ok_or_else(|| "找不到待预览的视频文件".to_string())?
  } else {
    let uploads = state
      .uploads
      .lock()
      .map_err(|_| "VideoState 锁定失败".to_string())?;
    upload_id
      .as_ref()
      .and_then(|id| uploads.get(id))
      .cloned()
      .ok_or_else(|| "未找到待压缩的视频文件".to_string())?
  };

  let dir = video_temp_dir();
  fs::create_dir_all(&dir).map_err(|e| format!("创建临时输出目录失败: {e}"))?;
  let output_id = next_id("out");

  let app_clone = app.clone();

  let (result, output_path) = tauri::async_runtime::spawn_blocking(move || {
    let custom_ref = custom_ffmpeg_path.as_deref();
    let (ffmpeg_path, _) = find_working_binary("ffmpeg", custom_ref)
      .ok_or_else(|| "未找到 FFmpeg，请先安装 FFmpeg 或在设置中指定可执行文件路径".to_string())?;
    let ffprobe_path = find_working_binary("ffprobe", custom_ref).map(|(p, _)| p);

    let input_probe = probe_video(ffprobe_path.as_deref(), &input_path);
    let alpha = input_probe
      .video_alpha
      .unwrap_or_else(|| probe_alpha_with_ffmpeg(&ffmpeg_path, &input_path));
    let keep_mov = alpha.present
      && preview_for_output_id.is_none()
      && input_path.extension().is_some_and(|ext| ext.eq_ignore_ascii_case("mov"));
    let ext = match (keep_mov, alpha.present) {
      (true, _) => "mov",
      (_, true) => "webm",
      _ => "mp4",
    };
    let output_path = dir.join(format!("{output_id}.{ext}"));

    let (scale, crf, prores_quality, encode_preset, audio_bitrate) = match preset.as_str() {
      "high" => ("", "21", "4", "medium", "192k"),
      "compact" => (
        "scale='if(gte(iw,ih),min(iw,1280),-2)':'if(gte(iw,ih),-2,min(ih,1280))'",
        "31",
        "12",
        "slow",
        "96k",
      ),
      _ => (
        "scale='if(gte(iw,ih),min(iw,1920),-2)':'if(gte(iw,ih),-2,min(ih,1920))'",
        "26",
        "8",
        "medium",
        "128k",
      ),
    };
    let pad = "pad=ceil(iw/2)*2:ceil(ih/2)*2";
    let resize = if scale.is_empty() { pad.to_string() } else { format!("{scale},{pad}") };

    let mut args = vec!["-y".to_string()];
    if let Some(decoder) = alpha.decoder {
      args.extend(["-c:v", decoder].map(str::to_string));
    }
    args.extend(["-i".to_string(), input_path.to_string_lossy().into_owned()]);
    if alpha.present {
      args.extend(["-map", "0:V:0", "-map", "0:a:0?"].map(str::to_string));
    }
    if keep_mov {
      args.extend([
        "-c:v", "prores_ks", "-profile:v", "4444", "-qscale:v", prores_quality,
        "-pix_fmt", "yuva444p10le", "-alpha_bits", "16", "-movflags", "+faststart",
      ].map(str::to_string));
      if !scale.is_empty() {
        args.extend(["-vf", scale].map(str::to_string));
      }
    } else if alpha.present {
      args.extend(["-vf".to_string(), format!("format=yuva420p,{resize}:color=black@0")]);
      args.extend([
        "-c:v", "libvpx-vp9", "-b:v", "0", "-crf", crf,
        "-deadline", "good", "-cpu-used", "2", "-pix_fmt", "yuva420p",
      ].map(str::to_string));
    } else {
      args.extend([
        "-vf", &resize, "-c:v", "libx264", "-crf", crf, "-preset", encode_preset,
        "-pix_fmt", "yuv420p", "-movflags", "+faststart",
      ].map(str::to_string));
    }

    if strip_audio {
      args.push("-an".to_string());
    } else {
      let audio_encoder = if ext == "webm" { "libopus" } else { "aac" };
      args.extend(["-c:a", audio_encoder, "-b:a", audio_bitrate].map(str::to_string));
    }

    let result = run_ffmpeg_with_progress(
      &app_clone,
      &job_id,
      &ffmpeg_path,
      ffprobe_path.as_deref(),
      &args,
      &output_id,
      &output_path,
      &input_probe,
      false,
    )?;
    Ok::<_, String>((result, output_path))
  })
  .await
  .map_err(|e| format!("执行视频压缩任务失败: {e}"))??;

  let mut outputs = state
    .outputs
    .lock()
    .map_err(|_| "VideoState 锁定失败".to_string())?;
  outputs.insert(result.output_id.clone(), output_path);
  Ok(result)
}

#[tauri::command]
pub async fn video_convert_start(
  app: AppHandle,
  state: State<'_, VideoState>,
  job_id: String,
  upload_id: String,
  target_format: String,
  fast_remux: bool,
  custom_ffmpeg_path: Option<String>,
) -> Result<VideoCompressResult, String> {
  let input_path = {
    let uploads = state
      .uploads
      .lock()
      .map_err(|_| "VideoState 锁定失败".to_string())?;
    uploads
      .get(&upload_id)
      .cloned()
      .ok_or_else(|| "未找到待转换的视频文件".to_string())?
  };

  let ext = match target_format.as_str() {
    "mp4" | "mov" | "mkv" | "webm" | "gif" | "mp3" => target_format.as_str(),
    _ => return Err("不支持的目标格式".to_string()),
  };

  let dir = video_temp_dir();
  fs::create_dir_all(&dir).map_err(|e| format!("创建临时输出目录失败: {e}"))?;
  let output_id = next_id("out");
  let output_path = dir.join(format!("{output_id}.{ext}"));

  let app_clone = app.clone();
  let output_path_clone = output_path.clone();
  let output_id_clone = output_id.clone();
  let target_clone = target_format.clone();

  let run_res = tauri::async_runtime::spawn_blocking(move || -> Result<VideoCompressResult, String> {
    let custom_ref = custom_ffmpeg_path.as_deref();
    let (ffmpeg_path, _) = find_working_binary("ffmpeg", custom_ref)
      .ok_or_else(|| "未找到 FFmpeg，请先安装 FFmpeg 或在设置中指定可执行文件路径".to_string())?;
    let ffprobe_path = find_working_binary("ffprobe", custom_ref).map(|(p, _)| p);

    let input_probe = probe_video(ffprobe_path.as_deref(), &input_path);
    let input_str = input_path.to_string_lossy().to_string();

    if target_clone == "mp3" && !input_probe.has_audio {
      return Err("该文件不包含音轨，无法提取为 MP3".to_string());
    }

    let is_h264 = input_probe.video_codec.as_deref() == Some("h264");
    let is_hevc = input_probe.video_codec.as_deref() == Some("hevc");
    let is_aac_or_none = !input_probe.has_audio || input_probe.audio_codec.as_deref() == Some("aac");

    let can_remux = fast_remux
      && match target_clone.as_str() {
        "mp4" | "mov" => is_h264 && is_aac_or_none,
        "mkv" => is_h264 || is_hevc,
        _ => false,
      };

    let mut args = vec!["-y".to_string(), "-i".to_string(), input_str];
    let mut used_remux = false;

    match target_clone.as_str() {
      "mp4" | "mov" => {
        if can_remux {
          used_remux = true;
          args.extend(["-c".to_string(), "copy".to_string()]);
          args.extend(["-movflags".to_string(), "+faststart".to_string()]);
        } else {
          args.extend([
            "-vf".to_string(),
            "pad=ceil(iw/2)*2:ceil(ih/2)*2".to_string(),
            "-c:v".to_string(),
            "libx264".to_string(),
            "-crf".to_string(),
            "22".to_string(),
            "-preset".to_string(),
            "medium".to_string(),
            "-pix_fmt".to_string(),
            "yuv420p".to_string(),
            "-movflags".to_string(),
            "+faststart".to_string(),
            "-c:a".to_string(),
            "aac".to_string(),
            "-b:a".to_string(),
            "160k".to_string(),
          ]);
        }
      }
      "mkv" => {
        if can_remux {
          used_remux = true;
          args.extend(["-c".to_string(), "copy".to_string()]);
        } else {
          args.extend([
            "-vf".to_string(),
            "pad=ceil(iw/2)*2:ceil(ih/2)*2".to_string(),
            "-c:v".to_string(),
            "libx264".to_string(),
            "-crf".to_string(),
            "22".to_string(),
            "-preset".to_string(),
            "medium".to_string(),
            "-pix_fmt".to_string(),
            "yuv420p".to_string(),
            "-c:a".to_string(),
            "aac".to_string(),
            "-b:a".to_string(),
            "160k".to_string(),
          ]);
        }
      }
      "webm" => {
        args.extend([
          "-vf".to_string(),
          "pad=ceil(iw/2)*2:ceil(ih/2)*2".to_string(),
          "-c:v".to_string(),
          "libvpx-vp9".to_string(),
          "-crf".to_string(),
          "30".to_string(),
          "-b:v".to_string(),
          "0".to_string(),
          "-deadline".to_string(),
          "good".to_string(),
          "-cpu-used".to_string(),
          "4".to_string(),
          "-pix_fmt".to_string(),
          "yuv420p".to_string(),
          "-c:a".to_string(),
          "libopus".to_string(),
          "-b:a".to_string(),
          "128k".to_string(),
        ]);
      }
      "gif" => {
        args.extend([
          "-vf".to_string(),
          "fps=12,scale='min(640,iw)':-1:flags=lanczos,split[s0][s1];[s0]palettegen=stats_mode=diff[p];[s1][p]paletteuse=dither=bayer:bayer_scale=3".to_string(),
          "-loop".to_string(),
          "0".to_string(),
        ]);
      }
      "mp3" => {
        args.extend([
          "-vn".to_string(),
          "-c:a".to_string(),
          "libmp3lame".to_string(),
          "-q:a".to_string(),
          "2".to_string(),
        ]);
      }
      _ => {}
    }

    run_ffmpeg_with_progress(
      &app_clone,
      &job_id,
      &ffmpeg_path,
      ffprobe_path.as_deref(),
      &args,
      &output_id_clone,
      &output_path_clone,
      &input_probe,
      used_remux,
    )
  })
  .await
  .map_err(|e| format!("执行视频转换任务失败: {e}"))?;

  match run_res {
    Ok(res) => {
      let mut outputs = state
        .outputs
        .lock()
        .map_err(|_| "VideoState 锁定失败".to_string())?;
      outputs.insert(res.output_id.clone(), output_path);
      Ok(res)
    }
    Err(err) => Err(err),
  }
}

#[tauri::command]
pub async fn video_save_output(
  window: WebviewWindow,
  state: State<'_, VideoState>,
  output_id: String,
  suggested_name: String,
) -> Result<Option<String>, String> {
  let output_path = {
    let outputs = state
      .outputs
      .lock()
      .map_err(|_| "VideoState 锁定失败".to_string())?;
    outputs
      .get(&output_id)
      .cloned()
      .ok_or_else(|| "找不到处理后的输出文件".to_string())?
  };

  if !output_path.exists() {
    return Err("输出临时文件已不存在".to_string());
  }

  let saved_path = tauri::async_runtime::spawn_blocking(move || {
    save_existing_file(&window, &output_path, &suggested_name)
  })
  .await
  .map_err(|e| format!("执行保存任务失败: {e}"))??;

  if let (Some(path), Ok(mut saved)) = (&saved_path, state.saved_paths.lock()) {
    saved.insert(path.clone());
  }

  Ok(saved_path)
}

#[tauri::command]
pub fn video_reveal_file(state: State<'_, VideoState>, path: String) -> Result<(), String> {
  let allowed = {
    let saved = state
      .saved_paths
      .lock()
      .map_err(|_| "VideoState 锁定失败".to_string())?;
    saved.contains(&path)
  };
  if !allowed {
    return Err("不允许访问该文件路径".to_string());
  }

  let target = PathBuf::from(&path);
  if !target.exists() {
    return Err("文件已被移动或删除".to_string());
  }

  #[cfg(target_os = "macos")]
  {
    Command::new("open")
      .arg("-R")
      .arg(&target)
      .spawn()
      .map_err(|e| format!("打开访达失败: {e}"))?;
  }

  #[cfg(target_os = "windows")]
  {
    Command::new("explorer")
      .arg(format!("/select,{}", target.display()))
      .spawn()
      .map_err(|e| format!("打开资源管理器失败: {e}"))?;
  }

  #[cfg(all(unix, not(target_os = "macos")))]
  {
    if let Some(parent) = target.parent() {
      Command::new("xdg-open")
        .arg(parent)
        .spawn()
        .map_err(|e| format!("打开文件夹失败: {e}"))?;
    }
  }

  Ok(())
}

#[tauri::command]
pub fn video_read_output_chunk(
  state: State<'_, VideoState>,
  output_id: String,
  offset: u64,
  length: u64,
) -> Result<Response, String> {
  let output_path = {
    let outputs = state
      .outputs
      .lock()
      .map_err(|_| "VideoState 锁定失败".to_string())?;
    outputs
      .get(&output_id)
      .cloned()
      .ok_or_else(|| "找不到输出文件".to_string())?
  };

  let mut file = File::open(&output_path).map_err(|e| format!("打开输出文件失败: {e}"))?;
  file
    .seek(SeekFrom::Start(offset))
    .map_err(|e| format!("定位文件数据失败: {e}"))?;

  let capped = length.min(16 * 1024 * 1024) as usize;
  let mut buf = vec![0u8; capped];
  let n = file
    .read(&mut buf)
    .map_err(|e| format!("读取输出文件数据失败: {e}"))?;
  buf.truncate(n);
  Ok(Response::new(buf))
}

#[tauri::command]
pub fn video_cleanup_task(
  state: State<'_, VideoState>,
  job_id: Option<String>,
  upload_id: Option<String>,
  output_id: Option<String>,
) -> Result<(), String> {
  if let Some(jid) = job_id {
    if let Ok(mut jobs) = state.active_jobs.lock() {
      if let Some(handle) = jobs.remove(&jid) {
        handle.cancelled.store(true, Ordering::Relaxed);
        if let Ok(mut guard) = handle.child.lock() {
          if let Some(ref mut child) = *guard {
            let _ = child.kill();
          }
        }
      }
    }
  }

  if let Some(uid) = upload_id {
    if let Ok(mut uploads) = state.uploads.lock() {
      if let Some(path) = uploads.remove(&uid) {
        let _ = fs::remove_file(path);
      }
    }
  }

  if let Some(oid) = output_id {
    if let Ok(mut outputs) = state.outputs.lock() {
      if let Some(path) = outputs.remove(&oid) {
        let _ = fs::remove_file(path);
      }
    }
  }

  Ok(())
}
