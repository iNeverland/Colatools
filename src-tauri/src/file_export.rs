use std::fs::File;
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::ipc::{InvokeBody, Request};
use tauri::{Manager, Resource, ResourceId, WebviewWindow};
use tauri_plugin_dialog::DialogExt;
use tempfile::NamedTempFile;

fn choose_save_path(window: &WebviewWindow, suggested_name: &str) -> Result<Option<PathBuf>, String> {
  let safe_name = suggested_name.replace(['/', '\\', ':', '*', '?', '"', '<', '>', '|'], "_");
  let name = safe_name.trim();
  let mut dialog = window
    .app_handle()
    .dialog()
    .file()
    .set_parent(window)
    .set_title("选择保存位置")
    .set_file_name(name);
  if let Some(ext) = Path::new(name).extension().and_then(|ext| ext.to_str()) {
    dialog = dialog.add_filter(ext.to_uppercase(), &[ext]);
  }
  dialog
    .blocking_save_file()
    .map(|path| path.into_path().map_err(|e| format!("无法读取保存位置: {e}")))
    .transpose()
}

fn create_staging_file(target: &Path) -> Result<NamedTempFile, String> {
  let dir = target.parent().ok_or_else(|| "无法读取保存目录".to_string())?;
  NamedTempFile::new_in(dir).map_err(|e| format!("无法在所选位置创建文件: {e}"))
}

fn commit_file(file: NamedTempFile, target: &Path) -> Result<(), String> {
  file
    .persist(target)
    .map_err(|e| format!("保存文件失败: {e}"))?;
  Ok(())
}

pub fn save_existing_file(
  window: &WebviewWindow,
  source: &Path,
  name: &str,
) -> Result<Option<String>, String> {
  let Some(target) = choose_save_path(window, name)? else {
    return Ok(None);
  };
  let source = source
    .canonicalize()
    .map_err(|e| format!("无法读取输出文件: {e}"))?;
  if target.canonicalize().is_ok_and(|path| path == source) {
    return Err("请选择临时输出文件以外的位置".to_string());
  }
  let mut input = File::open(source).map_err(|e| format!("无法读取输出文件: {e}"))?;
  let mut file = create_staging_file(&target)?;
  io::copy(&mut input, &mut file).map_err(|e| format!("写入文件失败: {e}"))?;
  commit_file(file, &target)?;
  Ok(Some(target.to_string_lossy().into_owned()))
}

struct FileExport {
  target: PathBuf,
  file: Mutex<Option<NamedTempFile>>,
}

impl Resource for FileExport {}

#[tauri::command]
pub async fn begin_file_export(
  window: WebviewWindow,
  suggested_name: String,
) -> Result<Option<ResourceId>, String> {
  tauri::async_runtime::spawn_blocking(move || {
    let Some(target) = choose_save_path(&window, &suggested_name)? else {
      return Ok(None);
    };
    let file = create_staging_file(&target)?;
    let id = window.resources_table().add(FileExport {
      target,
      file: Mutex::new(Some(file)),
    });
    Ok(Some(id))
  })
  .await
  .map_err(|e| format!("打开保存窗口失败: {e}"))?
}

#[tauri::command]
pub fn write_file_export(window: WebviewWindow, request: Request<'_>) -> Result<(), String> {
  let id = request
    .headers()
    .get("x-export-id")
    .and_then(|value| value.to_str().ok()?.parse::<ResourceId>().ok())
    .ok_or_else(|| "缺少文件保存会话".to_string())?;
  let InvokeBody::Raw(bytes) = request.body() else {
    return Err("文件内容必须使用二进制传输".to_string());
  };
  let export = window
    .resources_table()
    .get::<FileExport>(id)
    .map_err(|e| e.to_string())?;
  let mut file = export.file.lock().map_err(|e| e.to_string())?;
  file.as_mut()
    .ok_or_else(|| "文件保存会话已结束".to_string())?
    .write_all(bytes)
    .map_err(|e| format!("写入文件失败: {e}"))
}

#[tauri::command]
pub fn finish_file_export(window: WebviewWindow, resource_id: ResourceId) -> Result<(), String> {
  let export = window
    .resources_table()
    .get::<FileExport>(resource_id)
    .map_err(|e| e.to_string())?;
  let file = export
    .file
    .lock()
    .map_err(|e| e.to_string())?
    .take()
    .ok_or_else(|| "文件保存会话已结束".to_string())?;
  commit_file(file, &export.target)
}
