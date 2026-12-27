use serde_json::Value;

const DEFAULT_SNOOZE: i64 = 10;
const DEFAULT_HISTORY_DAYS: i64 = 7;

#[derive(Clone, Debug, PartialEq)]
pub struct Settings {
    pub native: bool,
    pub in_app: bool,
    pub sound: bool,
    pub synced: bool,
    pub details: bool,
    pub notify_missed: bool,
    pub snooze: i64,
    pub history_days: i64,
    pub background: bool,
    pub menu_bar: bool,
    pub countdown: bool,
    pub twelve_hour: bool,
}

impl Settings {
    pub fn read(configuration: Option<&Value>) -> Self {
        let find = |section: &str, key: &str| configuration?.get(section)?.get(key);
        let flag = |section, key, fallback| {
            find(section, key)
                .and_then(Value::as_bool)
                .unwrap_or(fallback)
        };
        let number = |key, options: &[i64], fallback| {
            find("notifications", key)
                .and_then(Value::as_i64)
                .filter(|value| options.contains(value))
                .unwrap_or(fallback)
        };

        Self {
            native: flag("notifications", "native", true),
            in_app: flag("notifications", "in_app", true),
            sound: flag("notifications", "sound", true),
            synced: flag("notifications", "synced_reminders", true),
            details: flag("notifications", "show_details", true),
            notify_missed: find("notifications", "missed").and_then(Value::as_str)
                != Some("history"),
            snooze: number("snooze", &[5, 10, 15, 30, 60], DEFAULT_SNOOZE),
            history_days: number("history_days", &[0, 1, 7, 30], DEFAULT_HISTORY_DAYS),
            background: flag("notifications", "background", false),
            menu_bar: flag("menu_bar", "visible", false),
            countdown: flag("menu_bar", "countdown", false),
            twelve_hour: find("general", "time_format").and_then(Value::as_str) == Some("12h"),
        }
    }

    pub fn keeps_running(&self) -> bool {
        self.background || self.menu_bar
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn matches_the_defaults_and_values_of_the_interface() {
        let fixture: Value =
            serde_json::from_str(include_str!("../../../tests/fixtures/notifications.json"))
                .unwrap();
        let settings = |value: &Value| Settings::read(Some(value));
        let expected = |value: &Value| Settings {
            native: value["nativeAlerts"] == true,
            in_app: value["inAppAlerts"] == true,
            sound: value["alertSound"] == true,
            synced: value["syncedReminders"] == true,
            details: value["alertDetails"] == true,
            notify_missed: value["missedReminders"] == "notify",
            snooze: value["snoozeMinutes"].as_i64().unwrap(),
            history_days: value["alertHistoryDays"].as_i64().unwrap(),
            background: value["runInBackground"] == true,
            menu_bar: value["showMenuBar"] == true,
            countdown: value["menuBarCountdown"] == true,
            twelve_hour: value["timeFormat"] == "12h",
        };

        for case in ["defaults", "changed"] {
            assert_eq!(
                settings(&fixture[case]["configuration"]),
                expected(&fixture[case]["preferences"]),
                "{case}"
            );
        }
    }

    #[test]
    fn ignores_values_it_does_not_support() {
        let settings = Settings::read(Some(&json!({
            "notifications": { "native": "yes", "snooze": 7, "missed": 1, "history_days": -1 },
            "menu_bar": true,
        })));

        assert_eq!(settings, Settings::read(None));
    }
}
