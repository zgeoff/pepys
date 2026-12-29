use super::*;
use std::fs::{self, File};

const CONSUMER: &str = "github_pull_request";

#[tokio::test]
async fn it_waits_for_readers_the_live_writer_and_a_rollback_before_reclaiming() {
    let ctx = setup_test();
    let log = MemoryLog::seeded(STREAM, &["wave"]);
    let dir = ctx.config.consumer_dir(CONSUMER);
    let first = write_build(&ctx.config, &[build_listed(&version_hash('a'), "[]")]);
    up_listed(&ctx.config, &log, &first, None)
        .await
        .expect("first up");
    let mut live = None;
    run_pass(&ctx.config, &log, CONSUMER, &dir, &mut live)
        .await
        .expect("writer opens first");
    let old = dir.join(version_hash('a'));
    let file = old.join(DATABASE_FILE);
    let second = write_build(&ctx.config, &[build_listed(&version_hash('b'), "[ ]")]);
    up_listed(&ctx.config, &log, &second, None)
        .await
        .expect("swap");
    assert!(file.is_file());

    let reader = File::open(&old).expect("consumer");
    reader.lock_shared().expect("a query");
    run_pass(&ctx.config, &log, CONSUMER, &dir, &mut live)
        .await
        .expect("writer switches");
    assert!(file.is_file());
    drop(reader);
    live.as_mut().expect("live").cleanup_at = Some(tokio::time::Instant::now());

    let build = WriterLock::acquire(&dir.join("builds").join(version_hash('a')), Duration::ZERO)
        .await
        .expect("a rollback");
    run_pass(&ctx.config, &log, CONSUMER, &dir, &mut live)
        .await
        .expect("rollback in progress");
    assert!(file.is_file());
    drop(build);
    live.as_mut().expect("live").cleanup_at = Some(tokio::time::Instant::now());

    fs::write(old.join("note"), "keep").expect("another file");
    run_pass(&ctx.config, &log, CONSUMER, &dir, &mut live)
        .await
        .expect("retry");
    for name in [DATABASE_FILE, "consumer.db-wal", "consumer.db-tshm"] {
        assert!(!old.join(name).exists());
    }
    for name in ["note", "version.json", MODULE_FILE] {
        assert!(old.join(name).is_file());
    }
    assert!(dir.join(CURRENT_LINK).join(DATABASE_FILE).is_file());
    assert_eq!(log.read_tail(STREAM).await.expect("facts"), 1);
}

#[tokio::test]
async fn it_skips_an_unexpected_path_and_reclaims_the_next_previous_database() {
    let ctx = setup_test();
    let log = MemoryLog::seeded(STREAM, &["wave"]);
    let dir = ctx.config.consumer_dir(CONSUMER);
    let mut readers = Vec::new();
    for digit in ['a', 'b', 'c'] {
        let build = write_build(&ctx.config, &[build_listed(&version_hash(digit), "[]")]);
        up_listed(&ctx.config, &log, &build, None)
            .await
            .expect("up");
        let reader = File::open(dir.join(version_hash(digit))).expect("directory");
        reader.lock_shared().expect("reader");
        readers.push(reader);
    }
    let current_reader = readers.pop().expect("current reader");
    drop(readers);
    let first = dir.join(version_hash('a'));
    fs::rename(&first, dir.join("saved")).expect("move old version");
    symlink(version_hash('c'), &first).expect("link to current");

    let mut live = None;
    run_pass(&ctx.config, &log, CONSUMER, &dir, &mut live)
        .await
        .expect("retry pending");
    assert!(live.as_ref().expect("writer").cleanup_at.is_some());
    assert!(dir.join(CURRENT_LINK).join(DATABASE_FILE).is_file());
    assert!(!dir.join(version_hash('b')).join(DATABASE_FILE).exists());
    drop(current_reader);
}

#[tokio::test]
async fn it_clears_a_backlog_on_up_but_keeps_a_failed_build() {
    let ctx = setup_test();
    let log = MemoryLog::seeded(STREAM, &["wave"]);
    let dir = ctx.config.consumer_dir(CONSUMER);
    let first = write_build(&ctx.config, &[build_listed(&version_hash('a'), "[]")]);
    up_listed(&ctx.config, &log, &first, None)
        .await
        .expect("first up");
    let reader = File::open(dir.join(version_hash('a'))).expect("consumer");
    reader.lock_shared().expect("a query");
    let second = write_build(&ctx.config, &[build_listed(&version_hash('b'), "[ ]")]);
    up_listed(&ctx.config, &log, &second, None)
        .await
        .expect("swap");
    drop(reader);

    let failed = write_build(
        &ctx.config,
        &[build_listed(&version_hash('c'), "bad output")],
    );
    up_listed(&ctx.config, &log, &failed, None)
        .await
        .expect_err("failed replay");
    for digit in ['a', 'b', 'c'] {
        assert!(dir.join(version_hash(digit)).join(DATABASE_FILE).is_file());
    }
    up_listed(&ctx.config, &log, &second, None)
        .await
        .expect("catch up current");
    assert!(!dir.join(version_hash('a')).join(DATABASE_FILE).exists());
    for digit in ['b', 'c'] {
        assert!(dir.join(version_hash(digit)).join(DATABASE_FILE).is_file());
    }
}
