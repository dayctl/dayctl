use std::sync::Arc;

use rusqlite::Connection;
use tauri::State;

use crate::accounts::AuthState;
use crate::accounts::repository;
use crate::commands::app_info::IpcError;
use crate::database::{Database, Error, Result};

pub(super) type Store<'a> = State<'a, Arc<Database>>;

#[tauri::command]
pub async fn list_accounts(
    database: Store<'_>,
) -> std::result::Result<Vec<repository::Account>, IpcError> {
    run(database, repository::list).await
}

pub(super) struct AuthFinish<'a>(pub(super) &'a AuthState);

impl Drop for AuthFinish<'_> {
    fn drop(&mut self) {
        self.0.finish();
    }
}

pub(super) async fn run<T: Send + 'static>(
    database: Store<'_>,
    operation: impl FnOnce(&mut Connection) -> Result<T> + Send + 'static,
) -> std::result::Result<T, IpcError> {
    let database = Arc::clone(&database);
    tauri::async_runtime::spawn_blocking(move || database.with(operation))
        .await
        .map_err(|_| Error::Storage)
        .and_then(|result| result)
        .map_err(Into::into)
}

pub(super) fn ipc(code: &str, message: &str) -> IpcError {
    IpcError {
        code: code.to_owned(),
        message: message.to_owned(),
        detail: None,
    }
}
