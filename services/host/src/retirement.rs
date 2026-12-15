//! Retire an unlisted consumer before reclaiming any derived files.
use std::fs::{self, File, TryLockError};
use std::path::Path;
use std::time::Duration;

use crate::consumer::{check_hash, read_build_manifest};
use crate::error::HostError;
use crate::lock::WriterLock;
use crate::versions::{HostState, VersionState};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Action {
    Retire,
    Purge,
}

// A writer releases writer.lock between batches. Hold this lock across idle periods
// and builds too, without blocking the usual concurrent run and up.
fn activity(directory: &Path, exclusive: bool) -> Result<File, HostError> {
    let file = File::options()
        .read(true)
        .write(true)
        .create(true)
        .truncate(false)
        .open(directory.join("activity.lock"))?;
    let result = if exclusive {
        file.try_lock()
    } else {
        file.try_lock_shared()
    };
    match result {
        Ok(()) => Ok(file),
        Err(TryLockError::WouldBlock) => Err(HostError::Locked(directory.display().to_string())),
        Err(TryLockError::Error(error)) => Err(error.into()),
    }
}

pub(crate) fn hold_active(directory: &Path) -> Result<File, HostError> {
    fs::create_dir_all(directory)?;
    activity(directory, false)
}

/// Retire or purge only a consumer omitted from the deployment.
///
/// # Errors
/// Refuses active consumers, unexpected paths and unknown versions. Retry the same
/// command after an interruption to finish unlinking the recorded files.
pub async fn apply(
    store: &Path,
    manifest: &Path,
    consumer: &str,
    action: Action,
) -> Result<String, HostError> {
    if consumer.is_empty()
        || !consumer
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, b'_' | b'-'))
    {
        return Err(HostError::Config("expected a single consumer name".into()));
    }
    let directory = store.join(consumer);
    if !directory.symlink_metadata()?.is_dir()
        || !store.join("host.db").symlink_metadata()?.is_file()
    {
        return Err(HostError::Config(
            "expected a consumer directory and host.db".into(),
        ));
    }
    let _activity = activity(&directory, true)?;
    let _writer = WriterLock::acquire(&directory, Duration::ZERO).await?;
    if read_build_manifest(manifest)?
        .consumers
        .iter()
        .any(|entry| entry.name == consumer)
    {
        return Err(HostError::Config(format!(
            "remove {consumer} from the deployment first"
        )));
    }
    let state = HostState::open(&store.join("host.db")).await?;
    let versions = state.recorded(consumer).await?;
    if versions.is_empty() {
        return Err(HostError::Config(format!(
            "no recorded versions of {consumer}"
        )));
    }
    for (hash, _) in &versions {
        check_hash("recorded version", hash)?;
    }
    let current = directory.join("current");
    let active = state.find_hash(consumer, VersionState::Current).await?;
    if action == Action::Retire {
        if !current.is_symlink() && current.try_exists()? {
            return Err(HostError::Config(
                "expected current to be a symbolic link".into(),
            ));
        }
        if let Some(hash) = active {
            state
                .move_to(consumer, &hash, VersionState::Previous)
                .await?;
        } else if !versions.iter().any(|(_, s)| *s == VersionState::Previous) {
            return Err(HostError::Config(format!(
                "{consumer} has no version to retire"
            )));
        }
        if current.is_symlink() {
            fs::remove_file(&current)?;
        }
        File::open(&directory)?.sync_all()?;
        return Ok(format!("{consumer}: retired, kept the derived versions"));
    }
    if active.is_some() || current.is_symlink() || current.try_exists()? {
        return Err(HostError::Config(format!(
            "retire {consumer} before purging it"
        )));
    }
    purge(&directory, consumer, &state, &versions).await
}

async fn purge(
    directory: &Path,
    consumer: &str,
    state: &HostState,
    versions: &[(String, VersionState)],
) -> Result<String, HostError> {
    let builds = directory.join("builds");
    if builds.is_symlink() {
        return Err(HostError::Config("expected a builds directory".into()));
    }
    for (hash, status) in versions {
        if !matches!(status, VersionState::Previous | VersionState::Removed) {
            return Err(HostError::Config(format!(
                "unfinished version {hash} of {consumer}"
            )));
        }
        for path in [directory.join(hash), builds.join(hash)] {
            if path.is_symlink() || (path.try_exists()? && !path.is_dir()) {
                return Err(HostError::Config(format!(
                    "expected a version directory at {}",
                    path.display()
                )));
            }
        }
    }
    for (hash, status) in versions {
        if *status == VersionState::Previous {
            state.move_to(consumer, hash, VersionState::Removed).await?;
        }
        for path in [directory.join(hash), builds.join(hash)] {
            if path.try_exists()? {
                fs::remove_dir_all(path)?;
            }
        }
    }
    if builds.is_dir() {
        File::open(&builds)?.sync_all()?;
    }
    File::open(directory)?.sync_all()?;
    Ok(format!(
        "{consumer}: purged {} derived versions",
        versions.len()
    ))
}
