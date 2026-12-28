use std::path::{Path, PathBuf};

use crate::environment::configuration_directory_name;

pub const CONFIG_FILE_NAME: &str = "dayctl.toml";
pub const LAST_VALID_FILE_NAME: &str = "dayctl.toml.bak";
pub const PREVIOUS_FILE_NAME: &str = "dayctl.toml.previous";

fn config_home_from(xdg: Option<&str>, home: &Path) -> PathBuf {
    match xdg {
        Some(value) if Path::new(value).is_absolute() => PathBuf::from(value),
        _ => home.join(".config"),
    }
}

fn configuration_directory() -> Option<PathBuf> {
    let home = std::env::var_os("HOME").filter(|value| !value.is_empty())?;
    let xdg = std::env::var("XDG_CONFIG_HOME").ok();

    Some(config_home_from(xdg.as_deref(), Path::new(&home)).join(configuration_directory_name()))
}

pub fn configuration_file() -> Option<PathBuf> {
    Some(configuration_directory()?.join(CONFIG_FILE_NAME))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn prefers_an_absolute_xdg_config_home() {
        assert_eq!(
            config_home_from(Some("/opt/config"), Path::new("/Users/person")),
            PathBuf::from("/opt/config")
        );
    }

    #[test]
    fn falls_back_to_the_home_directory_for_relative_or_missing_values() {
        let home = Path::new("/Users/person");

        assert_eq!(config_home_from(None, home), home.join(".config"));
        assert_eq!(config_home_from(Some(""), home), home.join(".config"));
        assert_eq!(
            config_home_from(Some("relative"), home),
            home.join(".config")
        );
    }
}
