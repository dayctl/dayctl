use std::fs::{File, TryLockError};
use std::io;
use std::path::Path;

const LOCK_FILE: &str = "yellowey.lock";

pub struct InstanceLock {
    file: File,
}

impl Drop for InstanceLock {
    fn drop(&mut self) {
        let _ = self.file.unlock();
    }
}

pub fn acquire(directory: &Path) -> io::Result<Option<InstanceLock>> {
    std::fs::create_dir_all(directory)?;

    let file = File::options()
        .create(true)
        .truncate(false)
        .write(true)
        .open(directory.join(LOCK_FILE))?;
    match file.try_lock() {
        Ok(()) => Ok(Some(InstanceLock { file })),
        Err(TryLockError::WouldBlock) => Ok(None),
        Err(TryLockError::Error(error)) => Err(error),
    }
}

pub fn run_exclusively(directory: &Path, start: impl FnOnce()) -> io::Result<Option<InstanceLock>> {
    let lock = acquire(directory)?;
    if lock.is_some() {
        start();
    }
    Ok(lock)
}

#[cfg(test)]
mod tests {
    use std::io::{BufRead, BufReader};
    use std::path::{Path, PathBuf};
    use std::process::{Child, Command, Stdio};

    use super::{acquire, run_exclusively};

    const HOLDER: &str = "YELLOWEY_TEST_LOCK_DIRECTORY";

    fn directory() -> PathBuf {
        std::env::temp_dir().join(format!("yellowey-lock-{}", uuid::Uuid::new_v4()))
    }

    #[test]
    fn lock_holder_process() {
        let Ok(directory) = std::env::var(HOLDER) else {
            return;
        };
        let lock = acquire(Path::new(&directory)).unwrap();
        println!("locked={}", lock.is_some());
        let mut line = String::new();
        std::io::stdin().read_line(&mut line).unwrap();
    }

    fn start(directory: &Path) -> (Child, bool) {
        let mut child = Command::new(std::env::current_exe().unwrap())
            .args([
                "instance::tests::lock_holder_process",
                "--exact",
                "--nocapture",
            ])
            .env(HOLDER, directory)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()
            .unwrap();
        let locked = BufReader::new(child.stdout.as_mut().unwrap())
            .lines()
            .map(Result::unwrap)
            .find_map(|line| line.split_once("locked=").map(|(_, value)| value == "true"))
            .unwrap();
        (child, locked)
    }

    #[test]
    fn a_second_process_is_refused_until_the_first_one_ends() {
        let directory = directory();
        let (mut first, locked) = start(&directory);
        assert!(locked);

        let (mut second, locked) = start(&directory);
        assert!(!locked);
        assert!(acquire(&directory).unwrap().is_none());
        drop(second.stdin.take());
        second.wait().unwrap();

        drop(first.stdin.take());
        assert!(first.wait().unwrap().success());
        assert!(acquire(&directory).unwrap().is_some());
        std::fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn a_refused_instance_starts_nothing() {
        let directory = directory();
        let (mut first, locked) = start(&directory);
        assert!(locked);
        let database = directory.join("yellowey.sqlite3");
        let mut started = false;

        let refused = run_exclusively(&directory, || {
            started = true;
            crate::database::Database::new(database.clone())
                .with(|_| Ok(()))
                .unwrap();
        });

        assert!(refused.unwrap().is_none());
        assert!(!started);
        assert!(!database.exists(), "no migration may run");

        drop(first.stdin.take());
        first.wait().unwrap();
        std::fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn a_killed_process_leaves_nothing_to_clean_up() {
        let directory = directory();
        let (mut holder, locked) = start(&directory);
        assert!(locked);

        holder.kill().unwrap();
        holder.wait().unwrap();

        assert!(directory.join(super::LOCK_FILE).exists());
        assert!(acquire(&directory).unwrap().is_some());
        std::fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn other_directories_are_independent_and_dropping_releases() {
        let (production, test) = (directory(), directory());

        let held = acquire(&production).unwrap();
        assert!(held.is_some());
        assert!(acquire(&test).unwrap().is_some());
        assert!(acquire(&production.join(".")).unwrap().is_none());

        drop(held);
        assert!(acquire(&production).unwrap().is_some());
        for directory in [production, test] {
            std::fs::remove_dir_all(directory).unwrap();
        }
    }
}
