use std::fs;
use std::sync::Arc;

use serde_json::json;

use super::*;

struct Sandbox {
    directory: PathBuf,
    store: ConfigurationStore,
}

impl Sandbox {
    fn new() -> Self {
        let directory =
            std::env::temp_dir().join(format!("dayctl-config-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&directory).unwrap();
        let store = ConfigurationStore::new(directory.join(path::CONFIG_FILE_NAME));

        Self { directory, store }
    }

    fn write(&self, text: &str) {
        fs::write(self.store.file(), text).unwrap();
    }

    fn text(&self) -> String {
        fs::read_to_string(self.store.file()).unwrap()
    }
}

impl Drop for Sandbox {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.directory);
    }
}

fn change(path: &[&str], value: serde_json::Value) -> ConfigurationUpdate {
    ConfigurationUpdate {
        path: path.iter().map(|segment| (*segment).to_owned()).collect(),
        value,
    }
}

#[test]
fn reports_a_missing_file_without_creating_it() {
    let sandbox = Sandbox::new();
    let snapshot = sandbox.store.read();

    assert_eq!((snapshot.text, snapshot.error), (None, None));
    assert!(!sandbox.store.file().exists());
}

#[test]
fn creates_the_file_with_the_first_override_only() {
    let sandbox = Sandbox::new();
    let snapshot = sandbox
        .store
        .update(&[change(&["appearance", "mode"], json!("dark"))])
        .unwrap();

    assert_eq!(
        snapshot.data,
        Some(json!({ "schema_version": 2, "appearance": { "mode": "dark" } }))
    );
}

#[test]
fn never_overwrites_an_invalid_file() {
    let sandbox = Sandbox::new();
    sandbox.write("[appearance]\nmode = \"light\"\n");
    sandbox.store.read();

    let broken = "# my settings\n[appearance\nmode = \"dark\"\n";
    sandbox.write(broken);

    let error = sandbox
        .store
        .update(&[change(&["events", "style"], json!("solid"))])
        .unwrap_err();
    let snapshot = sandbox.store.read();

    assert_eq!(error.code, "CONFIG_INVALID");
    assert_eq!(sandbox.text(), broken);
    assert!(snapshot.recovered);
    assert_eq!(
        snapshot.data,
        Some(json!({ "appearance": { "mode": "light" } }))
    );
}

#[test]
fn keeps_the_replaced_file_even_when_it_is_invalid() {
    let sandbox = Sandbox::new();
    sandbox.write("broken = ");
    sandbox.store.replace(None).unwrap();

    assert_eq!(sandbox.text(), document::EMPTY_CONFIGURATION);
    assert_eq!(
        fs::read_to_string(sandbox.store.previous()).unwrap(),
        "broken = "
    );
}

#[test]
fn rejects_an_invalid_import_and_keeps_the_file() {
    let sandbox = Sandbox::new();
    sandbox.write("a = 1\n");

    assert_eq!(
        sandbox.store.replace(Some("a = ")).unwrap_err().code,
        "CONFIG_INVALID"
    );
    assert_eq!(sandbox.text(), "a = 1\n");
}

#[test]
fn keeps_every_concurrent_update() {
    let sandbox = Arc::new(Sandbox::new());
    let writers = (0..8)
        .map(|index| {
            let sandbox = Arc::clone(&sandbox);
            std::thread::spawn(move || {
                let key = format!("key_{index}");
                sandbox
                    .store
                    .update(&[change(&["events", &key], json!(index))])
                    .unwrap();
            })
        })
        .collect::<Vec<_>>();

    for writer in writers {
        writer.join().unwrap();
    }

    let data = sandbox.store.read().data.unwrap();
    assert_eq!(data["events"].as_object().unwrap().len(), 8);
}

#[cfg(unix)]
#[test]
fn writes_through_a_symbolic_link_and_keeps_permissions() {
    use std::os::unix::fs::{PermissionsExt, symlink};

    let sandbox = Sandbox::new();
    let target = sandbox.directory.join("dotfiles.toml");
    fs::write(&target, "a = 1\n").unwrap();
    fs::set_permissions(&target, fs::Permissions::from_mode(0o600)).unwrap();
    symlink(&target, sandbox.store.file()).unwrap();

    sandbox.store.update(&[change(&["b"], json!(2))]).unwrap();

    assert!(
        fs::symlink_metadata(sandbox.store.file())
            .unwrap()
            .is_symlink()
    );
    assert_eq!(fs::read_to_string(&target).unwrap(), "a = 1\nb = 2\n");
    assert_eq!(
        fs::metadata(&target).unwrap().permissions().mode() & 0o777,
        0o600
    );
}

#[test]
fn exports_without_replacing_an_existing_file() {
    let sandbox = Sandbox::new();
    let downloads = sandbox.directory.join("downloads");
    fs::create_dir(&downloads).unwrap();
    sandbox.write("a = 1\n");

    let first = sandbox.store.export_to(&downloads).unwrap();
    sandbox.write("a = 2\n");
    let second = sandbox.store.export_to(&downloads).unwrap();

    assert_eq!(fs::read_to_string(first).unwrap(), "a = 1\n");
    assert_eq!(fs::read_to_string(second).unwrap(), "a = 2\n");
}
