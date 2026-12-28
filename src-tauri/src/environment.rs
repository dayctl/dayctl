use std::io;
use std::path::Path;

pub const PRODUCTION_IDENTIFIER: &str = "app.dayctl.calendar";
pub const DEVELOPMENT_IDENTIFIER: &str = "app.dayctl.calendar.dev";

pub const fn is_development() -> bool {
    cfg!(debug_assertions) || tauri::is_dev()
}

pub fn isolate(identifier: &mut String) {
    if is_development() && identifier == PRODUCTION_IDENTIFIER {
        DEVELOPMENT_IDENTIFIER.clone_into(identifier);
    }
}

pub fn default_identifier() -> &'static str {
    if is_development() {
        DEVELOPMENT_IDENTIFIER
    } else {
        PRODUCTION_IDENTIFIER
    }
}

pub fn configuration_directory_name() -> &'static str {
    if is_development() {
        "dayctl-dev"
    } else {
        "dayctl"
    }
}

pub fn refuse_production_storage(
    identifier: &str,
    directory: &Path,
    bundle_identifier: Option<&str>,
) -> io::Result<()> {
    if is_development() {
        refuse(identifier, directory, bundle_identifier)
    } else {
        Ok(())
    }
}

fn refuse(identifier: &str, directory: &Path, bundle_identifier: Option<&str>) -> io::Result<()> {
    let refused = || {
        io::Error::new(
            io::ErrorKind::PermissionDenied,
            "A development build cannot use the storage of the released application.",
        )
    };
    if identifier == PRODUCTION_IDENTIFIER || bundle_identifier == Some(PRODUCTION_IDENTIFIER) {
        return Err(refused());
    }
    std::fs::create_dir_all(directory)?;
    let directory = directory.canonicalize()?;
    let shared = |path: &Path| {
        path.components()
            .any(|part| part.as_os_str() == PRODUCTION_IDENTIFIER)
    };
    if shared(&directory) {
        return Err(refused());
    }
    let database = directory.join("dayctl.sqlite3");
    match database.canonicalize() {
        Ok(target) if shared(&target) => Err(refused()),
        Err(error) if error.kind() != io::ErrorKind::NotFound => Err(error),
        _ => Ok(()),
    }
}

#[cfg(target_os = "macos")]
pub fn bundle_identifier() -> Option<String> {
    objc2_foundation::NSBundle::mainBundle()
        .bundleIdentifier()
        .map(|identifier| identifier.to_string())
}

#[cfg(not(target_os = "macos"))]
pub fn bundle_identifier() -> Option<String> {
    None
}

#[cfg(test)]
mod tests {
    use std::path::PathBuf;

    use super::*;

    fn scratch() -> PathBuf {
        let path =
            std::env::temp_dir().join(format!("dayctl-environment-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&path).unwrap();
        path
    }

    #[test]
    fn a_development_build_replaces_only_the_production_identifier() {
        let mut identifier = PRODUCTION_IDENTIFIER.to_owned();
        isolate(&mut identifier);
        assert_eq!(identifier, DEVELOPMENT_IDENTIFIER);

        let mut custom = "app.dayctl.calendar.test".to_owned();
        isolate(&mut custom);
        assert_eq!(custom, "app.dayctl.calendar.test");
    }

    #[test]
    fn production_storage_is_refused_by_name_path_link_and_bundle() {
        let root = scratch();
        let production = root.join(PRODUCTION_IDENTIFIER);
        let development = root.join(DEVELOPMENT_IDENTIFIER);
        std::fs::create_dir_all(&production).unwrap();
        std::fs::write(production.join("dayctl.sqlite3"), b"").unwrap();

        let check = |id, path: &Path, bundle| refuse(id, path, bundle).is_ok();
        assert!(check(DEVELOPMENT_IDENTIFIER, &development, None));
        assert!(!check(PRODUCTION_IDENTIFIER, &development, None));
        assert!(!check(DEVELOPMENT_IDENTIFIER, &production, None));
        assert!(!check(
            DEVELOPMENT_IDENTIFIER,
            &development,
            Some(PRODUCTION_IDENTIFIER)
        ));

        #[cfg(unix)]
        {
            let linked = root.join("linked");
            std::os::unix::fs::symlink(&production, &linked).unwrap();
            assert!(!check(DEVELOPMENT_IDENTIFIER, &linked, None));
            std::os::unix::fs::symlink(
                production.join("dayctl.sqlite3"),
                development.join("dayctl.sqlite3"),
            )
            .unwrap();
            assert!(!check(DEVELOPMENT_IDENTIFIER, &development, None));
        }
        std::fs::remove_dir_all(root).unwrap();
    }
}
