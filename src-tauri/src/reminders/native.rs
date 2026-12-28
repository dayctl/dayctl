#[cfg(target_os = "macos")]
mod platform;
#[cfg(not(target_os = "macos"))]
mod unsupported;

#[cfg(target_os = "macos")]
pub use platform::*;
#[cfg(not(target_os = "macos"))]
pub use unsupported::*;
