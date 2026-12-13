use std::fs;
use std::io;
use std::path::PathBuf;
use std::sync::{Mutex, MutexGuard, PoisonError};

use serde::{Deserialize, Serialize};

use super::geometry::Rect;

#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct WindowState {
    pub enabled: bool,
    pub bounds: Option<Rect>,
    pub maximized: bool,
    pub fullscreen: bool,
}

pub struct WindowStateStore {
    path: PathBuf,
    state: Mutex<WindowState>,
}

impl WindowStateStore {
    pub fn open(path: PathBuf) -> Self {
        let state = fs::read(&path)
            .ok()
            .and_then(|bytes| serde_json::from_slice(&bytes).ok())
            .unwrap_or_default();

        Self {
            path,
            state: Mutex::new(state),
        }
    }

    pub fn state(&self) -> MutexGuard<'_, WindowState> {
        self.state.lock().unwrap_or_else(PoisonError::into_inner)
    }

    pub fn set_enabled(&self, enabled: bool) -> io::Result<()> {
        {
            let mut state = self.state();
            if enabled {
                state.enabled = true;
            } else {
                *state = WindowState::default();
            }
        }
        self.save()
    }

    pub fn save(&self) -> io::Result<()> {
        let bytes = serde_json::to_vec(&*self.state())?;
        if let Some(directory) = self.path.parent() {
            fs::create_dir_all(directory)?;
        }
        let pending = self.path.with_extension("tmp");
        fs::write(&pending, bytes)?;
        fs::rename(pending, &self.path)
    }
}

#[cfg(test)]
mod tests {
    use std::fs;
    use std::path::PathBuf;

    use super::{Rect, WindowState, WindowStateStore};

    fn temporary_path() -> PathBuf {
        std::env::temp_dir()
            .join(format!("yellowey-window-{}", uuid::Uuid::new_v4()))
            .join("window-state.json")
    }

    #[test]
    fn keeps_geometry_while_enabled_and_drops_it_when_disabled() {
        let path = temporary_path();
        let store = WindowStateStore::open(path.clone());
        assert_eq!(*store.state(), WindowState::default());

        store.set_enabled(true).unwrap();
        store.state().bounds = Some(Rect {
            x: 1.0,
            y: 2.0,
            width: 800.0,
            height: 600.0,
        });
        store.save().unwrap();
        assert!(
            WindowStateStore::open(path.clone())
                .state()
                .bounds
                .is_some()
        );

        store.set_enabled(false).unwrap();
        assert_eq!(
            *WindowStateStore::open(path.clone()).state(),
            WindowState::default()
        );
        fs::remove_dir_all(path.parent().unwrap()).unwrap();
    }

    #[test]
    fn treats_a_corrupted_file_as_disabled() {
        let path = temporary_path();
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(&path, b"{not json").unwrap();

        assert_eq!(
            *WindowStateStore::open(path.clone()).state(),
            WindowState::default()
        );
        fs::remove_dir_all(path.parent().unwrap()).unwrap();
    }
}
