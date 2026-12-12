use crate::commands::app_info::IpcError;
use crate::database::{Error, Result};

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SyncFailure {
    pub stage: &'static str,
    pub code: String,
}

pub(super) struct StageError {
    pub stage: &'static str,
    pub error: Error,
}

impl StageError {
    /// Logs the stage and error code before the caller receives only the error.
    pub fn report(self) -> Error {
        let failure = self.failure();
        eprintln!(
            "[yellowey] sync failed stage=\"{}\" code={}",
            failure.stage, failure.code
        );
        self.error
    }

    pub fn failure(&self) -> SyncFailure {
        Self::failure_of(self.stage, &self.error)
    }

    pub fn failure_of(stage: &'static str, error: &Error) -> SyncFailure {
        SyncFailure {
            stage,
            code: IpcError::from(error).code,
        }
    }
}

pub(super) trait AtStage<T> {
    fn at(self, stage: &'static str) -> std::result::Result<T, StageError>;
}

impl<T> AtStage<T> for Result<T> {
    fn at(self, stage: &'static str) -> std::result::Result<T, StageError> {
        self.map_err(|error| StageError { stage, error })
    }
}
