use objc2_app_kit::{
    NSHapticFeedbackManager, NSHapticFeedbackPattern, NSHapticFeedbackPerformanceTime,
    NSHapticFeedbackPerformer,
};
use serde::Deserialize;

#[derive(Clone, Copy, Debug, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum HapticPattern {
    Alignment,
    LevelChange,
}

#[tauri::command]
pub fn perform_haptic_feedback(pattern: HapticPattern) {
    let pattern = match pattern {
        HapticPattern::Alignment => NSHapticFeedbackPattern::Alignment,
        HapticPattern::LevelChange => NSHapticFeedbackPattern::LevelChange,
    };

    NSHapticFeedbackManager::defaultPerformer().performFeedbackPattern_performanceTime(
        pattern,
        NSHapticFeedbackPerformanceTime::DrawCompleted,
    );
}
