use super::*;
use crate::retirement::{Action, apply};

async fn deploy_for_retirement() -> TestHost {
    let ctx = setup_test();
    for digit in ['a', 'b'] {
        let file = write_build(&ctx.config, &[build_listed(&version_hash(digit), "[]")]);
        up_listed(&ctx.config, &MemoryLog::seeded(STREAM, &["a"]), &file, None)
            .await
            .expect("deploy");
    }
    write_build(&ctx.config, &[]);
    ctx
}

const OWNER: &str = "github_pull_request";

impl TestHost {
    async fn maintain(&self, action: Action) -> Result<String, HostError> {
        apply(
            &self.config.store_dir,
            &self.config.consumers,
            OWNER,
            action,
        )
        .await
    }

    async fn demote(&self) {
        self.config
            .host_state()
            .await
            .expect("state")
            .move_to(OWNER, &version_hash('b'), VersionState::Previous)
            .await
            .expect("record retirement");
    }
}

#[tokio::test]
async fn it_releases_a_table_without_losing_the_retired_version() {
    let ctx = deploy_for_retirement().await;
    let mut replacement = build_listed(&version_hash('b'), "[]").0.to_version();
    replacement.name = "other".to_owned();
    assert!(matches!(
        check_table_owners(&ctx.config, &replacement),
        Err(HostError::TableOwned { .. })
    ));

    ctx.maintain(Action::Retire).await.expect("retire");

    check_table_owners(&ctx.config, &replacement).expect("released");
    let state = ctx.config.host_state().await.expect("state");
    assert_eq!(
        state.state(OWNER, &version_hash('b')).await.expect("read"),
        Some(VersionState::Previous)
    );
    let dir = ctx.config.consumer_dir(OWNER);
    assert_eq!(
        reconcile_current(&dir, &state, OWNER)
            .await
            .expect("repair"),
        None
    );
    assert!(!dir.join("current").is_symlink());
    assert!(dir.join(version_hash('b')).join("consumer.db").is_file());
}

#[tokio::test]
async fn it_restores_a_relisted_consumer() {
    let ctx = deploy_for_retirement().await;
    ctx.maintain(Action::Retire).await.expect("retire");
    let (listed, bytes) = build_listed(&version_hash('b'), "[]");
    let file = write_build(&ctx.config, &[(listed.clone(), bytes)]);

    up_listed(&ctx.config, &MemoryLog::seeded(STREAM, &["a"]), &file, None)
        .await
        .expect("restore");

    assert_eq!(
        read_current_version(&ctx.config, OWNER).expect("read"),
        Some(listed.to_version())
    );
}

#[tokio::test]
async fn it_refuses_rollback_to_an_unlisted_consumer() {
    let ctx = deploy_for_retirement().await;
    ctx.maintain(Action::Retire).await.expect("retire");

    let result = up_kept(
        &ctx.config,
        &MemoryLog::seeded(STREAM, &["a"]),
        OWNER,
        &version_hash('b'),
    )
    .await;

    assert!(matches!(result,Err(HostError::UnknownConsumer(name)) if name==OWNER));
}

#[tokio::test]
async fn it_finishes_retirement_after_the_state_change() {
    let ctx = deploy_for_retirement().await;
    ctx.demote().await;

    ctx.maintain(Action::Retire).await.expect("retry retire");

    assert!(!ctx.config.consumer_dir(OWNER).join("current").is_symlink());
}

#[tokio::test]
async fn it_retires_a_consumer_with_its_pointer_already_detached() {
    let ctx = deploy_for_retirement().await;
    std::fs::remove_file(ctx.config.consumer_dir(OWNER).join("current")).expect("detach");

    ctx.maintain(Action::Retire).await.expect("retire");

    let state = ctx.config.host_state().await.expect("state");
    assert_eq!(
        state
            .find_hash(OWNER, VersionState::Current)
            .await
            .expect("read"),
        None
    );
}

#[tokio::test]
async fn it_refuses_to_retire_a_listed_consumer() {
    let ctx = deploy_for_retirement().await;
    write_build(&ctx.config, &[build_listed(&version_hash('b'), "[]")]);
    let result = ctx.maintain(Action::Retire).await;
    assert!(
        matches!(result,Err(HostError::Config(message)) if message.contains("from the deployment"))
    );
}

#[tokio::test]
async fn it_refuses_to_retire_while_a_host_is_active() {
    let ctx = deploy_for_retirement().await;
    let _busy = crate::retirement::hold_active(&ctx.config.consumer_dir(OWNER)).expect("active");
    let result = ctx.maintain(Action::Retire).await;
    assert!(matches!(result, Err(HostError::Locked(_))));
}

#[tokio::test]
async fn it_refuses_an_unexpected_current_file() {
    let ctx = deploy_for_retirement().await;
    let path = ctx.config.consumer_dir(OWNER).join("current");
    std::fs::remove_file(&path).expect("detach");
    std::fs::write(&path, "note").expect("write");

    let result = ctx.maintain(Action::Retire).await;

    assert!(matches!(result,Err(HostError::Config(message)) if message.contains("symbolic link")));
    assert_eq!(std::fs::read_to_string(path).expect("read"), "note");
}

#[tokio::test]
async fn it_refuses_a_path_in_place_of_a_consumer_name() {
    let ctx = setup_test();
    let result = apply(
        &ctx.config.store_dir,
        &ctx.config.consumers,
        "../other",
        Action::Purge,
    )
    .await;
    assert!(
        matches!(result,Err(HostError::Config(message)) if message.contains("single consumer name"))
    );
}

#[tokio::test]
async fn it_refuses_to_retire_an_already_purged_consumer() {
    let ctx = deploy_for_retirement().await;
    ctx.maintain(Action::Retire).await.expect("retire");
    ctx.maintain(Action::Purge).await.expect("purge");

    let result = ctx.maintain(Action::Retire).await;

    assert!(
        matches!(result, Err(HostError::Config(message)) if message.contains("has no version to retire"))
    );
}

#[tokio::test]
async fn it_refuses_retirement_without_a_recorded_version() {
    let ctx = setup_test();
    let dir = ctx.config.consumer_dir(OWNER);
    std::fs::create_dir_all(&dir).expect("folder");
    std::fs::create_dir_all(ctx.config.consumers.parent().expect("parent")).expect("build");
    write_build(&ctx.config, &[]);
    ctx.config.host_state().await.expect("state");
    let result = ctx.maintain(Action::Retire).await;
    assert!(
        matches!(result,Err(HostError::Config(message)) if message.contains("no recorded versions"))
    );
}

#[tokio::test]
async fn it_refuses_purge_while_current_even_without_a_link() {
    let ctx = deploy_for_retirement().await;
    std::fs::remove_file(ctx.config.consumer_dir(OWNER).join("current")).expect("detach");
    let result = ctx.maintain(Action::Purge).await;
    assert!(matches!(result,Err(HostError::Config(message)) if message.contains("before purging")));
}

#[tokio::test]
async fn it_refuses_purge_before_retirement_unlinks_current() {
    let ctx = deploy_for_retirement().await;
    ctx.demote().await;
    let result = ctx.maintain(Action::Purge).await;
    assert!(matches!(result,Err(HostError::Config(message)) if message.contains("before purging")));
}

#[tokio::test]
async fn it_preserves_an_unfinished_build() {
    let ctx = deploy_for_retirement().await;
    ctx.maintain(Action::Retire).await.expect("retire");
    ctx.config
        .host_state()
        .await
        .expect("state")
        .register(OWNER, &version_hash('c'))
        .await
        .expect("register");

    let result = ctx.maintain(Action::Purge).await;

    assert!(
        matches!(result,Err(HostError::Config(message)) if message.contains("unfinished version"))
    );
}

#[tokio::test]
async fn it_refuses_a_builds_link() {
    let ctx = deploy_for_retirement().await;
    ctx.maintain(Action::Retire).await.expect("retire");
    let dir = ctx.config.consumer_dir(OWNER);
    std::fs::rename(dir.join("builds"), dir.join("elsewhere")).expect("move");
    symlink("elsewhere", dir.join("builds")).expect("link");

    let result = ctx.maintain(Action::Purge).await;

    assert!(
        matches!(result,Err(HostError::Config(message)) if message.contains("builds directory"))
    );
}

#[tokio::test]
async fn it_checks_every_version_path_before_removing_the_first() {
    let ctx = deploy_for_retirement().await;
    let dir = ctx.config.consumer_dir(OWNER);
    ctx.maintain(Action::Retire).await.expect("retire");
    std::fs::rename(dir.join(version_hash('b')), dir.join("elsewhere")).expect("move");
    symlink("elsewhere", dir.join(version_hash('b'))).expect("link");

    let result = ctx.maintain(Action::Purge).await;

    assert!(
        matches!(result,Err(HostError::Config(message)) if message.contains("version directory"))
    );
    assert!(dir.join(version_hash('a')).join("version.json").is_file());
    assert!(dir.join("elsewhere/consumer.db").is_file());
}

#[tokio::test]
async fn it_purges_only_retired_files_and_can_finish_after_a_stop() {
    let ctx = deploy_for_retirement().await;
    let dir = ctx.config.consumer_dir(OWNER);
    ctx.maintain(Action::Retire).await.expect("retire");
    ctx.config
        .host_state()
        .await
        .expect("state")
        .move_to(OWNER, &version_hash('a'), VersionState::Removed)
        .await
        .expect("stop before deletion");
    std::fs::write(dir.join("note"), "keep").expect("unrelated file");

    ctx.maintain(Action::Purge).await.expect("finish purge");

    let state = ctx.config.host_state().await.expect("state");
    for hash in [version_hash('a'), version_hash('b')] {
        assert_eq!(
            state.state(OWNER, &hash).await.expect("read"),
            Some(VersionState::Removed)
        );
        assert!(!dir.join(&hash).exists());
        assert!(!dir.join("builds").join(&hash).exists());
    }
    assert!(dir.join("note").is_file());
}
