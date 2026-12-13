use serde::Serialize;

use super::app_info::IpcError;

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum LoginItemStatus {
    Enabled,
    Disabled,
    RequiresApproval,
    Unsupported,
}

#[tauri::command]
pub async fn login_item_status() -> Result<LoginItemStatus, IpcError> {
    tauri::async_runtime::spawn_blocking(|| {
        #[cfg(target_os = "macos")]
        return objc2::rc::autoreleasepool(|_| platform::status());

        #[cfg(not(target_os = "macos"))]
        platform::status()
    })
    .await
    .map_err(|_| {
        unavailable(
            "LOGIN_ITEM_STATUS_FAILED",
            "Unable to check launch at login",
        )
    })
}

#[tauri::command]
pub async fn set_login_item(enabled: bool) -> Result<LoginItemStatus, IpcError> {
    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(target_os = "macos")]
        return objc2::rc::autoreleasepool(|_| platform::set_enabled(enabled));

        #[cfg(not(target_os = "macos"))]
        platform::set_enabled(enabled)
    })
    .await
    .map_err(|_| unavailable("LOGIN_ITEM_FAILED", "Unable to change launch at login"))?
}

fn unavailable(code: &str, message: &str) -> IpcError {
    IpcError {
        code: code.to_owned(),
        message: message.to_owned(),
        detail: None,
    }
}

#[cfg(target_os = "macos")]
mod platform {
    use objc2::runtime::AnyClass;
    use objc2_service_management::{SMAppService, SMAppServiceStatus};

    use super::{IpcError, LoginItemStatus, unavailable};

    pub fn status() -> LoginItemStatus {
        if AnyClass::get(c"SMAppService").is_none() {
            return LoginItemStatus::Unsupported;
        }

        match unsafe { SMAppService::mainAppService().status() } {
            SMAppServiceStatus::Enabled => LoginItemStatus::Enabled,
            SMAppServiceStatus::RequiresApproval => LoginItemStatus::RequiresApproval,
            _ => LoginItemStatus::Disabled,
        }
    }

    pub fn set_enabled(enabled: bool) -> Result<LoginItemStatus, IpcError> {
        let current = status();

        if current == LoginItemStatus::Unsupported {
            return Err(unavailable(
                "UNSUPPORTED_PLATFORM",
                "Launch at login requires macOS 13 or later",
            ));
        }

        let registered = current != LoginItemStatus::Disabled;
        if enabled == registered {
            return Ok(current);
        }

        let result = unsafe {
            let service = SMAppService::mainAppService();
            if enabled {
                service.registerAndReturnError()
            } else {
                service.unregisterAndReturnError()
            }
        };
        let next = status();

        if result.is_err() && next != LoginItemStatus::RequiresApproval {
            return Err(unavailable(
                "LOGIN_ITEM_FAILED",
                "Unable to change launch at login",
            ));
        }

        Ok(next)
    }
}

#[cfg(not(target_os = "macos"))]
mod platform {
    use super::{IpcError, LoginItemStatus, unavailable};

    pub fn status() -> LoginItemStatus {
        LoginItemStatus::Unsupported
    }

    pub fn set_enabled(_enabled: bool) -> Result<LoginItemStatus, IpcError> {
        Err(unavailable(
            "UNSUPPORTED_PLATFORM",
            "Launch at login is supported on macOS only",
        ))
    }
}

#[cfg(test)]
mod tests {
    use super::LoginItemStatus;

    #[test]
    fn serializes_statuses_for_the_interface() {
        assert_eq!(
            serde_json::to_value(LoginItemStatus::RequiresApproval).unwrap(),
            serde_json::json!("requiresApproval")
        );
    }
}
