use std::fs::{self, File, TryLockError};
use std::path::Path;
use std::time::Duration;

use super::{CURRENT_LINK, DATABASE_FILE, HostError, HostState, VersionState, WriterLock};
use crate::consumer::check_hash;

// Only the live writer retries busy versions. Wait between attempts and never
// scan previous versions on the normal fact polling path.
pub(super) async fn previous(
    directory: &Path,
    state: &HostState,
    consumer: &str,
    current: &str,
) -> bool {
    match reclaim(directory, state, consumer, current).await {
        Ok(pending) => pending,
        Err(error) => {
            eprintln!("pepys: could not reclaim previous databases of {consumer}: {error}");
            true
        }
    }
}

// The caller holds the writer lock and has caught up the published version.
async fn reclaim(
    directory: &Path,
    state: &HostState,
    consumer: &str,
    current: &str,
) -> Result<bool, HostError> {
    let versions = state.recorded(consumer).await?;
    check_hash("current version", current)?;
    if !directory.symlink_metadata()?.is_dir()
        || directory.join("builds").is_symlink()
        || fs::read_link(directory.join(CURRENT_LINK))? != Path::new(current)
        || !directory.join(current).symlink_metadata()?.is_dir()
        || !directory
            .join(current)
            .join(DATABASE_FILE)
            .symlink_metadata()?
            .is_file()
        || !versions
            .iter()
            .any(|(hash, status)| hash == current && *status == VersionState::Current)
    {
        return Err(HostError::Config(format!(
            "cannot confirm the current version of {consumer}"
        )));
    }

    // A prior process might have stopped after renaming the link but before syncing it.
    File::open(directory)?.sync_all()?;
    let mut pending = false;
    for (hash, status) in versions {
        if status != VersionState::Previous || hash == current {
            continue;
        }
        match reclaim_one(directory, &hash).await {
            Ok(()) => {}
            Err(HostError::Locked(_)) => pending = true,
            Err(error) => {
                pending = true;
                eprintln!("pepys: could not reclaim {consumer}/{hash}: {error}");
            }
        }
    }
    Ok(pending)
}

async fn reclaim_one(directory: &Path, hash: &str) -> Result<(), HostError> {
    check_hash("previous version", hash)?;
    let version = directory.join(hash);
    let build = directory.join("builds").join(hash);
    if !version.try_exists()? {
        return Ok(());
    }
    if !version.symlink_metadata()?.is_dir() || build.is_symlink() {
        return Err(HostError::Config(format!(
            "unexpected version directory for {hash}"
        )));
    }
    let [db, wal, shm] = files(&version);
    if !db.try_exists()? && !wal.try_exists()? && !shm.try_exists()? {
        return Ok(());
    }
    // A rollback builds outside the writer lock. Never wait here while the
    // builder itself might be waiting for the writer.
    let _build = WriterLock::acquire(&build, Duration::ZERO).await?;
    if version.join("rebuilding").try_exists()? {
        return Ok(());
    }
    let readers = File::open(&version)?;
    if !exclusive(&readers)? {
        return Err(HostError::Locked(version.display().to_string()));
    }
    remove_database(&version)?;
    eprintln!("pepys: removed previous database {}", version.display());
    Ok(())
}

pub(super) fn begin_rebuild(directory: &Path) -> Result<Option<i32>, HostError> {
    let marker = directory.join("rebuilding");
    if directory.join(DATABASE_FILE).try_exists()? && !marker.try_exists()? {
        return Ok(None);
    }
    if !directory.symlink_metadata()?.is_dir() {
        return Err(HostError::Config("expected a version directory".into()));
    }
    // A stopped replay can leave a partial schema. Retry it from the start.
    let readers = File::open(directory)?;
    if !exclusive(&readers)? {
        return Err(HostError::Locked(directory.display().to_string()));
    }
    super::write_durably(&marker, b"")?;
    remove_database(directory)?;
    let counter = directory.join("feed-generation");
    let generation = match fs::read_to_string(&counter) {
        Ok(text) => text
            .parse::<i32>()
            .ok()
            .and_then(|n| n.checked_add(1))
            .filter(|n| *n > 0)
            .ok_or(HostError::OutOfBounds)?,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => 1,
        Err(error) => return Err(error.into()),
    };
    super::write_durably(&counter, generation.to_string().as_bytes())?;
    Ok(Some(generation))
}

// Only clear the marker after the promotion commits. A stop before publication
// leaves the old link in place, so reconciliation repeats this step.
pub(super) fn finish_rebuild(directory: &Path) -> Result<(), HostError> {
    if !directory.symlink_metadata()?.is_dir() {
        return Err(HostError::Config("expected a version directory".into()));
    }
    match fs::remove_file(directory.join("rebuilding")) {
        Ok(()) => File::open(directory)?.sync_all()?,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
        Err(error) => return Err(error.into()),
    }
    Ok(())
}

fn exclusive(file: &File) -> Result<bool, HostError> {
    match file.try_lock() {
        Ok(()) => Ok(true),
        Err(TryLockError::WouldBlock) => Ok(false),
        Err(TryLockError::Error(error)) => Err(error.into()),
    }
}

fn files(directory: &Path) -> [std::path::PathBuf; 3] {
    [DATABASE_FILE, "consumer.db-wal", "consumer.db-tshm"].map(|name| directory.join(name))
}

// Keep the manifest and module for replay. Make the missing database durable
// before removing its WAL, so a rollback can never resume a torn store.
fn remove_database(directory: &Path) -> Result<(), HostError> {
    if !directory.symlink_metadata()?.is_dir() {
        return Err(HostError::Config("expected a version directory".into()));
    }
    let folder = File::open(directory)?;
    for path in files(directory) {
        match fs::remove_file(&path) {
            Ok(()) => {}
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
            Err(error) => return Err(error.into()),
        }
        folder.sync_all()?;
    }
    Ok(())
}
