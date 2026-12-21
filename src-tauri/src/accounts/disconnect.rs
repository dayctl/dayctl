use std::collections::HashMap;
use std::sync::atomic::{AtomicU8, Ordering};
use std::sync::{Arc, Mutex};

use serde::Serialize;

#[derive(Clone, Copy, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) enum DisconnectStage {
    WaitingForSynchronization,
    PreparingDisconnect,
    Disconnecting,
    RemovingLocalCredentialsAndData,
    Completed,
    Cancelled,
    Failed,
}

impl DisconnectStage {
    const fn value(self) -> u8 {
        match self {
            Self::WaitingForSynchronization => 0,
            Self::PreparingDisconnect => 1,
            Self::Disconnecting => 2,
            Self::RemovingLocalCredentialsAndData => 3,
            Self::Completed => 4,
            Self::Cancelled => 5,
            Self::Failed => 6,
        }
    }

    pub(crate) const fn as_str(self) -> &'static str {
        match self {
            Self::WaitingForSynchronization => "waitingForSynchronization",
            Self::PreparingDisconnect => "preparingDisconnect",
            Self::Disconnecting => "disconnecting",
            Self::RemovingLocalCredentialsAndData => "removingLocalCredentialsAndData",
            Self::Completed => "completed",
            Self::Cancelled => "cancelled",
            Self::Failed => "failed",
        }
    }
}

pub(crate) struct DisconnectOperation {
    id: String,
    stage: AtomicU8,
}

impl DisconnectOperation {
    pub(crate) fn new(id: String) -> Self {
        Self {
            id,
            stage: AtomicU8::new(DisconnectStage::WaitingForSynchronization.value()),
        }
    }

    pub(crate) fn id(&self) -> &str {
        &self.id
    }

    pub(crate) fn stage(&self, stage: DisconnectStage) -> bool {
        loop {
            let current = self.stage.load(Ordering::SeqCst);
            if current == DisconnectStage::Cancelled.value() || current >= 4 {
                return false;
            }
            if self
                .stage
                .compare_exchange(current, stage.value(), Ordering::SeqCst, Ordering::SeqCst)
                .is_ok()
            {
                return true;
            }
        }
    }

    pub(crate) fn is_cancelled(&self) -> bool {
        self.stage.load(Ordering::SeqCst) == DisconnectStage::Cancelled.value()
    }

    pub(crate) fn cancel(&self) -> bool {
        loop {
            let stage = self.stage.load(Ordering::SeqCst);
            if stage >= DisconnectStage::Disconnecting.value() {
                return false;
            }
            if self
                .stage
                .compare_exchange(
                    stage,
                    DisconnectStage::Cancelled.value(),
                    Ordering::SeqCst,
                    Ordering::SeqCst,
                )
                .is_ok()
            {
                return true;
            }
        }
    }

    pub(crate) fn begin_irreversible_work(&self) -> bool {
        self.stage
            .compare_exchange(
                DisconnectStage::PreparingDisconnect.value(),
                DisconnectStage::Disconnecting.value(),
                Ordering::SeqCst,
                Ordering::SeqCst,
            )
            .is_ok()
    }
}

#[derive(Default)]
pub(crate) struct DisconnectRegistry {
    operations: Mutex<HashMap<String, (String, Arc<DisconnectOperation>)>>,
}

impl DisconnectRegistry {
    pub(crate) fn begin(
        &self,
        id: String,
        account_id: &str,
    ) -> Result<Arc<DisconnectOperation>, ()> {
        if id.is_empty() || id.len() > 64 {
            return Err(());
        }
        let mut operations = self
            .operations
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        if operations.contains_key(&id)
            || operations
                .values()
                .any(|(active_account, _)| active_account == account_id)
        {
            return Err(());
        }
        let operation = Arc::new(DisconnectOperation::new(id.clone()));
        operations.insert(id, (account_id.to_owned(), Arc::clone(&operation)));
        Ok(operation)
    }

    pub(crate) fn cancel(&self, id: &str) -> bool {
        self.operations
            .lock()
            .unwrap_or_else(|error| error.into_inner())
            .get(id)
            .is_some_and(|(_, operation)| operation.cancel())
    }

    pub(crate) fn finish(&self, id: &str) {
        self.operations
            .lock()
            .unwrap_or_else(|error| error.into_inner())
            .remove(id);
    }
}

#[cfg(test)]
#[path = "disconnect_tests.rs"]
mod tests;
