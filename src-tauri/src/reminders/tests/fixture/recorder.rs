use super::super::super::alert::Alert;
use super::super::super::engine::Notifier;
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering::Relaxed};

#[derive(Default)]
pub struct Recorder {
    pub denied: AtomicBool,
    pub in_front: AtomicBool,
    pub rejecting: AtomicBool,
    pub(super) presented: Mutex<Vec<Alert>>,
    pub(super) withdrawn: Mutex<Vec<String>>,
}

impl Notifier for Recorder {
    fn authorized(&self) -> bool {
        !self.denied.load(Relaxed)
    }
    fn shows_in_app(&self, _: &str) -> bool {
        self.in_front.load(Relaxed)
    }
    fn present(&self, alerts: &[Alert]) -> Vec<String> {
        self.presented.lock().unwrap().extend_from_slice(alerts);
        if !self.rejecting.load(Relaxed) {
            return Vec::new();
        }
        alerts.iter().map(|alert| alert.id.clone()).collect()
    }
    fn withdraw(&self, ids: &[String]) {
        self.withdrawn.lock().unwrap().extend_from_slice(ids);
    }
}
