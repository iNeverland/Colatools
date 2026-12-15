mod file_export;
mod video;

use base64::{engine::general_purpose::STANDARD as BASE64_STANDARD, Engine as _};
use serde::{Deserialize, Serialize};
use tauri::Manager;

#[derive(Debug, Deserialize)]
struct TinifyInputInfo {
  size: u64,
  #[serde(rename = "type")]
  mime_type: String,
}

#[derive(Debug, Deserialize)]
struct TinifyOutputInfo {
  size: u64,
  #[serde(rename = "type")]
  mime_type: String,
  width: u32,
  height: u32,
  ratio: f64,
  url: String,
}

#[derive(Debug, Deserialize)]
struct TinifyShrinkResponse {
  input: TinifyInputInfo,
  output: TinifyOutputInfo,
}

#[derive(Debug, Deserialize)]
struct TinifyErrorResponse {
  message: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct TinifyConvertSpec {
  #[serde(rename = "type")]
  target_type: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct TinifyTransformSpec {
  background: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct TinifyConvertRequest {
  convert: TinifyConvertSpec,
  #[serde(skip_serializing_if = "Option::is_none")]
  transform: Option<TinifyTransformSpec>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TinypngCompressResult {
  pub compressed_base64: String,
  pub input_size: u64,
  pub input_type: String,
  pub output_size: u64,
  pub output_type: String,
  pub width: u32,
  pub height: u32,
  pub ratio: f64,
  pub compression_count: Option<u32>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TinypngVerifyResult {
  pub valid: bool,
  pub compression_count: Option<u32>,
  pub message: Option<String>,
}

fn build_auth_header(api_key: &str) -> String {
  let token = BASE64_STANDARD.encode(format!("api:{}", api_key.trim()));
  format!("Basic {token}")
}

fn parse_compression_count(headers: &reqwest::header::HeaderMap) -> Option<u32> {
  headers
    .get("compression-count")
    .and_then(|v| v.to_str().ok())
    .and_then(|s| s.trim().parse::<u32>().ok())
}

fn format_tinify_http_error(status: reqwest::StatusCode, body: &str) -> String {
  let parsed = serde_json::from_str::<TinifyErrorResponse>(body).ok();
  let api_msg = parsed
    .as_ref()
    .and_then(|e| e.message.as_deref())
    .unwrap_or("")
    .trim();

  match status.as_u16() {
    401 => "HTTP 401: TinyPNG API Key 无效或未授权".to_string(),
    429 => "HTTP 429: 本月压缩额度已达上限".to_string(),
    415 => "HTTP 415: 不支持的图片格式（仅支持 PNG / JPG / WebP / AVIF / JXL）".to_string(),
    400 => {
      if api_msg.is_empty() {
        "HTTP 400: 图片数据无效或不支持该转换参数".to_string()
      } else {
        format!("HTTP 400: {api_msg}")
      }
    }
    code => {
      if api_msg.is_empty() {
        format!("HTTP {code}: TinyPNG 接口请求失败")
      } else {
        format!("HTTP {code}: {api_msg}")
      }
    }
  }
}

async fn shrink_image_bytes(
  client: &reqwest::Client,
  auth: &str,
  data_base64: &str,
  mime_type: &str,
) -> Result<(TinifyShrinkResponse, Option<u32>), String> {
  let raw_bytes = BASE64_STANDARD
    .decode(data_base64.trim())
    .map_err(|e| format!("读取图片二进制数据失败: {e}"))?;
  if raw_bytes.is_empty() {
    return Err("图片内容为空".to_string());
  }

  let shrink_resp = client
    .post("https://api.tinify.com/shrink")
    .header(reqwest::header::AUTHORIZATION, auth)
    .header(reqwest::header::CONTENT_TYPE, mime_type)
    .body(raw_bytes)
    .send()
    .await
    .map_err(|e| format!("连接 TinyPNG 服务失败: {e}"))?;

  let shrink_status = shrink_resp.status();
  let compression_count = parse_compression_count(shrink_resp.headers());
  let shrink_text = shrink_resp
    .text()
    .await
    .map_err(|e| format!("读取 TinyPNG 响应失败: {e}"))?;

  if !shrink_status.is_success() {
    return Err(format_tinify_http_error(shrink_status, &shrink_text));
  }

  let parsed: TinifyShrinkResponse = serde_json::from_str(&shrink_text)
    .map_err(|e| format!("解析 TinyPNG 响应 JSON 失败: {e}"))?;

  if !parsed.output.url.starts_with("https://api.tinify.com/") {
    return Err("TinyPNG 返回了异常的输出下载地址".to_string());
  }

  Ok((parsed, compression_count))
}

#[tauri::command]
async fn tinypng_compress(
  api_key: String,
  data_base64: String,
  mime_type: String,
) -> Result<TinypngCompressResult, String> {
  let trimmed_key = api_key.trim();
  if trimmed_key.is_empty() {
    return Err("请先配置 TinyPNG API Key".to_string());
  }

  let auth = build_auth_header(trimmed_key);
  let client = reqwest::Client::new();
  let (parsed, compression_count) =
    shrink_image_bytes(&client, &auth, &data_base64, &mime_type).await?;

  let download_resp = client
    .get(&parsed.output.url)
    .header(reqwest::header::AUTHORIZATION, &auth)
    .send()
    .await
    .map_err(|e| format!("下载压缩后图片失败: {e}"))?;

  let download_status = download_resp.status();
  if !download_status.is_success() {
    let err_text = download_resp.text().await.unwrap_or_default();
    return Err(format_tinify_http_error(download_status, &err_text));
  }

  let compressed_bytes = download_resp
    .bytes()
    .await
    .map_err(|e| format!("读取压缩图片字节失败: {e}"))?;

  Ok(TinypngCompressResult {
    compressed_base64: BASE64_STANDARD.encode(&compressed_bytes),
    input_size: parsed.input.size,
    input_type: parsed.input.mime_type,
    output_size: parsed.output.size,
    output_type: parsed.output.mime_type,
    width: parsed.output.width,
    height: parsed.output.height,
    ratio: parsed.output.ratio,
    compression_count,
  })
}

#[tauri::command]
async fn tinypng_convert(
  api_key: String,
  data_base64: String,
  mime_type: String,
  target_type: String,
  background: Option<String>,
) -> Result<TinypngCompressResult, String> {
  let trimmed_key = api_key.trim();
  if trimmed_key.is_empty() {
    return Err("请先配置 TinyPNG API Key".to_string());
  }

  let auth = build_auth_header(trimmed_key);
  let client = reqwest::Client::new();
  let (parsed, shrink_count) =
    shrink_image_bytes(&client, &auth, &data_base64, &mime_type).await?;

  let transform = if target_type == "image/jpeg" {
    background
      .map(|bg| bg.trim().to_string())
      .filter(|bg| !bg.is_empty())
      .map(|bg| TinifyTransformSpec { background: bg })
  } else {
    None
  };

  let payload = TinifyConvertRequest {
    convert: TinifyConvertSpec {
      target_type: target_type.clone(),
    },
    transform,
  };

  let convert_resp = client
    .post(&parsed.output.url)
    .header(reqwest::header::AUTHORIZATION, &auth)
    .json(&payload)
    .send()
    .await
    .map_err(|e| format!("请求格式转换失败: {e}"))?;

  let convert_status = convert_resp.status();
  let convert_count = parse_compression_count(convert_resp.headers());
  let content_type = convert_resp
    .headers()
    .get(reqwest::header::CONTENT_TYPE)
    .and_then(|v| v.to_str().ok())
    .unwrap_or(&target_type)
    .to_string();

  if !convert_status.is_success() {
    let err_text = convert_resp.text().await.unwrap_or_default();
    return Err(format_tinify_http_error(convert_status, &err_text));
  }

  let converted_bytes = convert_resp
    .bytes()
    .await
    .map_err(|e| format!("读取转换后图片字节失败: {e}"))?;

  let output_size = converted_bytes.len() as u64;
  let ratio = if parsed.input.size > 0 {
    output_size as f64 / parsed.input.size as f64
  } else {
    1.0
  };

  Ok(TinypngCompressResult {
    compressed_base64: BASE64_STANDARD.encode(&converted_bytes),
    input_size: parsed.input.size,
    input_type: parsed.input.mime_type,
    output_size,
    output_type: content_type,
    width: parsed.output.width,
    height: parsed.output.height,
    ratio,
    compression_count: convert_count.or(shrink_count),
  })
}

#[tauri::command]
async fn tinypng_verify_key(api_key: String) -> Result<TinypngVerifyResult, String> {
  let trimmed_key = api_key.trim();
  if trimmed_key.is_empty() {
    return Ok(TinypngVerifyResult {
      valid: false,
      compression_count: None,
      message: Some("请输入 API Key".to_string()),
    });
  }

  let auth = build_auth_header(trimmed_key);
  let client = reqwest::Client::new();

  // Official Tinify key validation pattern: empty POST /shrink returns 400 when valid, 401 when invalid.
  let resp = client
    .post("https://api.tinify.com/shrink")
    .header(reqwest::header::AUTHORIZATION, auth)
    .body(Vec::<u8>::new())
    .send()
    .await
    .map_err(|e| format!("连接 TinyPNG 服务失败: {e}"))?;

  let status = resp.status();
  let compression_count = parse_compression_count(resp.headers());

  if status.as_u16() == 401 {
    return Ok(TinypngVerifyResult {
      valid: false,
      compression_count: None,
      message: Some("API Key 无效或已失效".to_string()),
    });
  }

  if status.as_u16() == 429 {
    return Ok(TinypngVerifyResult {
      valid: true,
      compression_count,
      message: Some("API Key 有效，但本月免费额度已用完".to_string()),
    });
  }

  Ok(TinypngVerifyResult {
    valid: true,
    compression_count,
    message: None,
  })
}

#[tauri::command]
async fn fetch_network_beijing_time() -> Result<u64, String> {
  let client = reqwest::Client::builder()
    .timeout(std::time::Duration::from_millis(2800))
    .build()
    .map_err(|e| format!("初始化网络请求失败: {e}"))?;

  // 1. Suning sys time (epoch ms)
  if let Ok(resp) = client.get("https://f.m.suning.com/api/ct.do").send().await {
    if let Ok(val) = resp.json::<serde_json::Value>().await {
      if let Some(ms) = val.get("currentTime").and_then(|v| v.as_u64()) {
        if ms > 1_000_000_000_000 {
          return Ok(ms);
        }
      }
    }
  }

  // 2. Taobao timestamp API (epoch ms string)
  if let Ok(resp) = client
    .get("https://acs.m.taobao.com/gw/mtop.common.getTimestamp/")
    .send()
    .await
  {
    if let Ok(val) = resp.json::<serde_json::Value>().await {
      if let Some(t_str) = val
        .get("data")
        .and_then(|d| d.get("t"))
        .and_then(|v| v.as_str())
      {
        if let Ok(ms) = t_str.trim().parse::<u64>() {
          if ms > 1_000_000_000_000 {
            return Ok(ms);
          }
        }
      }
    }
  }

  // 3. WorldTimeAPI Asia/Shanghai (unixtime seconds -> ms)
  if let Ok(resp) = client
    .get("https://worldtimeapi.org/api/timezone/Asia/Shanghai")
    .send()
    .await
  {
    if let Ok(val) = resp.json::<serde_json::Value>().await {
      if let Some(sec) = val.get("unixtime").and_then(|v| v.as_u64()) {
        if sec > 1_000_000_000 {
          return Ok(sec * 1000);
        }
      }
    }
  }

  Err("无法获取联网北京时间".to_string())
}

#[tauri::command]
async fn fetch_china_holidays(year: u32) -> Result<String, String> {
  if !(2000..=2100).contains(&year) {
    return Err("年份超出有效范围".to_string());
  }

  let client = reqwest::Client::builder()
    .timeout(std::time::Duration::from_millis(5000))
    .build()
    .map_err(|e| format!("初始化网络请求失败: {e}"))?;

  let urls = [
    format!("https://cdn.jsdelivr.net/gh/NateScarlet/holiday-cn@master/{year}.json"),
    format!("https://fastly.jsdelivr.net/gh/NateScarlet/holiday-cn@master/{year}.json"),
    format!("https://raw.githubusercontent.com/NateScarlet/holiday-cn/master/{year}.json"),
    format!("https://timor.tech/api/holiday/year/{year}"),
  ];

  for url in urls {
    if let Ok(resp) = client.get(&url).send().await {
      if resp.status().is_success() {
        if let Ok(text) = resp.text().await {
          if let Ok(val) = serde_json::from_str::<serde_json::Value>(&text) {
            if val.get("days").is_some() || val.get("holiday").is_some() {
              return Ok(text);
            }
          }
        }
      }
    }
  }

  Err("无法获取中国法定节假日数据".to_string())
}

#[cfg(desktop)]
fn center_main_window(window: &tauri::WebviewWindow) -> tauri::Result<()> {
  let Some(monitor) = window.current_monitor()? else {
    return window.center();
  };
  let size = window.outer_size()?;
  let origin = monitor.position();
  let screen = monitor.size();
  let work = monitor.work_area();

  // Center on the full display, shifting only as needed to clear the taskbar or dock.
  let position = |start: i32, length: u32, extent: u32, work_start: i32, available: u32| {
    let centered = start + (length as i32 - extent as i32) / 2;
    centered.clamp(work_start, work_start + available.saturating_sub(extent) as i32)
  };
  window.set_position(tauri::PhysicalPosition::new(
    position(origin.x, screen.width, size.width, work.position.x, work.size.width),
    position(origin.y, screen.height, size.height, work.position.y, work.size.height),
  ))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  video::cleanup_temp_dir_on_startup();
  let builder = tauri::Builder::default();

  #[cfg(desktop)]
  let builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
    if let Some(window) = app.get_webview_window("main") {
      let _ = window.unminimize();
      if matches!(window.is_maximized(), Ok(false)) && matches!(window.is_fullscreen(), Ok(false)) {
        let _ = center_main_window(&window);
      }
      let _ = window.show();
      let _ = window.set_focus();
    }
  }));

  builder
    .plugin(tauri_plugin_updater::Builder::new().build())
    .plugin(tauri_plugin_process::init())
    .plugin(tauri_plugin_dialog::init())
    .manage(video::VideoState::default())
    .invoke_handler(tauri::generate_handler![
      tinypng_compress,
      tinypng_convert,
      tinypng_verify_key,
      fetch_network_beijing_time,
      fetch_china_holidays,
      video::video_check_ffmpeg,
      video::video_install_ffmpeg,
      video::video_upload_init,
      video::video_upload_chunk,
      video::video_compress_start,
      video::video_convert_start,
      video::video_save_output,
      video::video_reveal_file,
      video::video_read_output_chunk,
      video::video_cleanup_task,
      file_export::begin_file_export,
      file_export::write_file_export,
      file_export::finish_file_export,
    ])
    .setup(|app| {
      if let Some(window) = app.get_webview_window("main") {
        #[cfg(desktop)]
        let _ = center_main_window(&window);
        window.show()?;
      }
      if cfg!(debug_assertions) {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;
      }
      Ok(())
    })
    .run(tauri::generate_context!())
    .expect("error while building tauri application");
}
