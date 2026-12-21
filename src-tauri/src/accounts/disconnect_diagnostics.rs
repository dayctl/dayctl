use std::time::Instant;

pub(crate) fn stage(stage: &'static str, started: Instant, outcome: &'static str) {
    eprintln!(
        "[dayctl] {}",
        serde_json::json!({
            "operation": "account_disconnect",
            "stage": stage,
            "duration_ms": started.elapsed().as_millis(),
            "outcome": outcome,
        })
    );
}
