use std::process::Command;

use super::app_info::IpcError;

pub const REPOSITORY_URL: &str = "https://github.com/dayctl/dayctl";

#[cfg(target_os = "macos")]
fn opener() -> Option<(&'static str, Vec<&'static str>)> {
    Some(("open", vec![]))
}

#[cfg(target_os = "windows")]
fn opener() -> Option<(&'static str, Vec<&'static str>)> {
    Some(("cmd", vec!["/C", "start", ""]))
}

#[cfg(target_os = "linux")]
fn opener() -> Option<(&'static str, Vec<&'static str>)> {
    Some(("xdg-open", vec![]))
}

#[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux")))]
fn opener() -> Option<(&'static str, Vec<&'static str>)> {
    None
}

pub fn open_repository_page() -> Result<(), IpcError> {
    open(REPOSITORY_URL, || IpcError {
        code: "OPEN_REPOSITORY_FAILED".to_owned(),
        message: "Unable to open the project repository".to_owned(),
        detail: None,
    })
}

pub(crate) fn open_link(url: &str) -> Result<(), IpcError> {
    let failure = || IpcError {
        code: "OPEN_LINK_FAILED".to_owned(),
        message: "Unable to open this link.".to_owned(),
        detail: None,
    };
    let parsed = reqwest::Url::parse(url).map_err(|_| failure())?;
    if parsed.scheme() != "https" || parsed.host_str().is_none() {
        return Err(failure());
    }
    open(parsed.as_str(), failure)
}

fn open(url: &str, failure: impl Fn() -> IpcError) -> Result<(), IpcError> {
    let (program, arguments) = opener().ok_or_else(&failure)?;

    Command::new(program)
        .args(arguments)
        .arg(url)
        .spawn()
        .map(|_| ())
        .map_err(|_| failure())
}

#[tauri::command]
pub fn open_repository() -> Result<(), IpcError> {
    open_repository_page()
}

#[cfg(test)]
mod tests {
    use super::{REPOSITORY_URL, open_link};

    #[test]
    fn refuses_links_that_are_not_web_pages() {
        for link in [
            "file:///etc/passwd",
            "http://example.test",
            "-a Calculator",
            "https://",
        ] {
            assert!(open_link(link).is_err());
        }
    }

    #[test]
    fn opens_only_the_project_repository_over_https() {
        assert!(REPOSITORY_URL.starts_with("https://github.com/"));
    }
}
