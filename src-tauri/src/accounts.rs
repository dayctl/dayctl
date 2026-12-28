pub mod commands;
pub(crate) mod disconnect;
pub(crate) mod disconnect_diagnostics;
pub(crate) mod repository;

#[cfg(target_os = "macos")]
pub(crate) mod caldav;
#[cfg(target_os = "macos")]
mod callback;
#[cfg(target_os = "macos")]
pub(crate) mod credentials;
#[cfg(target_os = "macos")]
pub(crate) mod google;
#[cfg(target_os = "macos")]
pub(crate) mod microsoft;
#[cfg(target_os = "macos")]
pub(crate) mod subscription;
#[cfg(target_os = "macos")]
pub(crate) mod token;

use std::sync::atomic::{AtomicBool, Ordering};

#[derive(Default)]
pub struct AuthState {
    pub active: AtomicBool,
    pub cancelled: AtomicBool,
}

impl AuthState {
    pub fn begin(&self) -> bool {
        let started = self
            .active
            .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
            .is_ok();
        if started {
            self.cancelled.store(false, Ordering::SeqCst);
        }
        started
    }

    pub fn finish(&self) {
        self.active.store(false, Ordering::SeqCst);
        self.cancelled.store(false, Ordering::SeqCst);
    }
}

#[cfg(test)]
mod tests {
    use super::AuthState;
    use std::sync::atomic::Ordering;

    #[test]
    fn authorization_is_single_session_and_cancellation_resets_on_next_session() {
        let state = AuthState::default();
        assert!(state.begin());
        assert!(!state.begin());
        state.cancelled.store(true, Ordering::SeqCst);
        state.finish();
        assert!(state.begin());
        assert!(!state.cancelled.load(Ordering::SeqCst));
        state.finish();
    }
}
