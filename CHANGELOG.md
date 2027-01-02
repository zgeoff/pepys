# Changelog

## [0.6.11](https://github.com/zgeoff/pepys/compare/v0.6.10...v0.6.11) (2027-01-02)

### Bug Fixes

- **deps:** keep a shared mcp sign-in alive ([#584](https://github.com/zgeoff/pepys/issues/584))
  ([70ee65a](https://github.com/zgeoff/pepys/commit/70ee65ada09c7e82850dbbb37fe37d9510730544))

## [0.6.10](https://github.com/zgeoff/pepys/compare/v0.6.9...v0.6.10) (2026-12-30)

### Features

- **api:** find records by meaning as well as by words
  ([#576](https://github.com/zgeoff/pepys/issues/576))
  ([ccbdab6](https://github.com/zgeoff/pepys/commit/ccbdab6fe5f3fb5234c7c4f56f877416e1ffe359))

## [0.6.9](https://github.com/zgeoff/pepys/compare/v0.6.8...v0.6.9) (2026-12-30)

### Features

- **source-github:** query issues, reviews, comments and repos
  ([#574](https://github.com/zgeoff/pepys/issues/574))
  ([1d59c1b](https://github.com/zgeoff/pepys/commit/1d59c1b43b79ec481592636eab88feb81b92bb2b))

## [0.6.8](https://github.com/zgeoff/pepys/compare/v0.6.7...v0.6.8) (2026-12-30)

### Bug Fixes

- **deps:** lock minimatch 11.0.31 past its dos advisory
  ([d7112ec](https://github.com/zgeoff/pepys/commit/d7112ec8e3c6342e843342a8f9664037a582ca40))

## [0.6.7](https://github.com/zgeoff/pepys/compare/v0.6.6...v0.6.7) (2026-12-29)

### Features

- **host:** reclaim previous databases after publication
  ([#569](https://github.com/zgeoff/pepys/issues/569))
  ([c43fd20](https://github.com/zgeoff/pepys/commit/c43fd20682b022c35b944cf7cdd086491753b061))

## [0.6.6](https://github.com/zgeoff/pepys/compare/v0.6.5...v0.6.6) (2026-12-29)

### Bug Fixes

- avoid scanning the change log on append and poll
  ([#567](https://github.com/zgeoff/pepys/issues/567))
  ([dd6727e](https://github.com/zgeoff/pepys/commit/dd6727ef29f29ff856be0a7a89b268ecd91acc0b))

## [0.6.5](https://github.com/zgeoff/pepys/compare/v0.6.4...v0.6.5) (2026-12-28)

### Bug Fixes

- **deps:** update @zgeoff/mcp-auth to 0.5.13 ([#560](https://github.com/zgeoff/pepys/issues/560))
  ([4e8d8c2](https://github.com/zgeoff/pepys/commit/4e8d8c203fe56acdfb5f9e5a6daa80a21426d61c))

## [0.6.4](https://github.com/zgeoff/pepys/compare/v0.6.3...v0.6.4) (2026-12-24)

### Bug Fixes

- **api:** keep quiet mcp listen streams open ([#545](https://github.com/zgeoff/pepys/issues/545))
  ([668f64e](https://github.com/zgeoff/pepys/commit/668f64e1a23b531ef9ca7ae5f3cb5121bbd719e1))

### Performance Improvements

- **telemetry:** read the period once for a usage report
  ([#546](https://github.com/zgeoff/pepys/issues/546))
  ([ce24223](https://github.com/zgeoff/pepys/commit/ce24223632893e71008a095737e012de3350f3c6))

## [0.6.3](https://github.com/zgeoff/pepys/compare/v0.6.2...v0.6.3) (2026-12-23)

### Bug Fixes

- **deps:** update @zgeoff/mcp-auth to v0.5.7 ([#532](https://github.com/zgeoff/pepys/issues/532))
  ([f6dba87](https://github.com/zgeoff/pepys/commit/f6dba87a5c9b1d2223b6384bacc3f6d999ed33b1))
- separate resumed session events, read redirected releases
  ([#530](https://github.com/zgeoff/pepys/issues/530))
  ([39b5bb7](https://github.com/zgeoff/pepys/commit/39b5bb7517f4b35379ebec9a9f221a21a25a45ce))

## [0.6.2](https://github.com/zgeoff/pepys/compare/v0.6.1...v0.6.2) (2026-12-18)

### Features

- **source-github:** keep workflow status, serve change feeds
  ([#506](https://github.com/zgeoff/pepys/issues/506))
  ([28b3e52](https://github.com/zgeoff/pepys/commit/28b3e52faf90c603d472b709a7bbc2f0d899b133))

## [0.6.1](https://github.com/zgeoff/pepys/compare/v0.6.0...v0.6.1) (2026-12-18)

### Bug Fixes

- **deps:** update wasmtime to 51.0.2 for three advisories
  ([#504](https://github.com/zgeoff/pepys/issues/504))
  ([55802cb](https://github.com/zgeoff/pepys/commit/55802cb65e6ac1f346b732f3a3ed3253f6434e1d))

## [0.6.0](https://github.com/zgeoff/pepys/compare/v0.5.3...v0.6.0) (2026-12-16)

### ⚠ BREAKING CHANGES

- install @pepys/store-turso in place of @pepys/kysely-turso. No shim is published under the old
  name.
- **source-telemetry:** move the forwarder to its own package
  ([#481](https://github.com/zgeoff/pepys/issues/481))
- @pepys/ingest no longer exports planAppends; import it from @pepys/kit.
- **ingest:** a deployment's entry file passes clock: systemClock and fetch to serveIngest, and a
  plug-in test that builds a PullContext by hand adds fetch.
- **kit:** take fetch as a required option of the fact batch sender
  ([#476](https://github.com/zgeoff/pepys/issues/476))

### Bug Fixes

- **host:** find the host binary from the repo root in the e2e test
  ([#493](https://github.com/zgeoff/pepys/issues/493))
  ([5d7fcb5](https://github.com/zgeoff/pepys/commit/5d7fcb5254aa0bc1cedbe760a0dc91414dbc49d9))

### Code Refactoring

- **ingest:** pass the clock and fetch into ingest and its pulls
  ([#477](https://github.com/zgeoff/pepys/issues/477))
  ([8cd7627](https://github.com/zgeoff/pepys/commit/8cd76274321be5bda6232b9dc11fe81786d4c903))
- **kit:** take fetch as a required option of the fact batch sender
  ([#476](https://github.com/zgeoff/pepys/issues/476))
  ([cde2950](https://github.com/zgeoff/pepys/commit/cde29503772ff01008bb6dfdafff77c19d7f1f07))
- move github dev entries to scripts, plan appends to kit
  ([#478](https://github.com/zgeoff/pepys/issues/478))
  ([0740276](https://github.com/zgeoff/pepys/commit/0740276ca7e11e819568b70f2b0726b08d09b65b))
- rename @pepys/kysely-turso to @pepys/store-turso
  ([#482](https://github.com/zgeoff/pepys/issues/482))
  ([d2cecde](https://github.com/zgeoff/pepys/commit/d2cecde16477a4790fd95460b188721a411209aa))
- **source-telemetry:** move the forwarder to its own package
  ([#481](https://github.com/zgeoff/pepys/issues/481))
  ([3c8f1ff](https://github.com/zgeoff/pepys/commit/3c8f1ff6cc306a1b9dbc5341ba462c998506f182))

## [0.5.3](https://github.com/zgeoff/pepys/compare/v0.5.2...v0.5.3) (2026-12-14)

### Features

- **host:** retire and purge unlisted consumers ([#461](https://github.com/zgeoff/pepys/issues/461))
  ([ba84038](https://github.com/zgeoff/pepys/commit/ba840388c933f4c303fddff0bd28bf2ab6b946cd))

## [0.5.2](https://github.com/zgeoff/pepys/compare/v0.5.1...v0.5.2) (2026-12-14)

### Performance Improvements

- **telemetry:** use time indexes for bounded reports
  ([#459](https://github.com/zgeoff/pepys/issues/459))
  ([49ba560](https://github.com/zgeoff/pepys/commit/49ba56062b7825367ebda41ac35f3156b5cd867b))

## [0.5.1](https://github.com/zgeoff/pepys/compare/v0.5.0...v0.5.1) (2026-12-13)

### Bug Fixes

- **api:** avoid a quadratic join in mcp search ([#457](https://github.com/zgeoff/pepys/issues/457))
  ([ff638fd](https://github.com/zgeoff/pepys/commit/ff638fd53cf7960e4d8830b244f84d36c31c4291))

## [0.5.0](https://github.com/zgeoff/pepys/compare/v0.4.8...v0.5.0) (2026-12-13)

### ⚠ BREAKING CHANGES

- **api:** expose bounded exploration and specialist tools explicitly
  ([#454](https://github.com/zgeoff/pepys/issues/454))

### Features

- **api:** expose bounded exploration and specialist tools explicitly
  ([#454](https://github.com/zgeoff/pepys/issues/454))
  ([6de7d45](https://github.com/zgeoff/pepys/commit/6de7d4553e9a3e1fe86fa5bf91f1f1696602feb2))

## [0.4.8](https://github.com/zgeoff/pepys/compare/v0.4.7...v0.4.8) (2026-12-09)

### Features

- **verify:** describe each feature as a map, on the new wringer
  ([#445](https://github.com/zgeoff/pepys/issues/445))
  ([cf391b2](https://github.com/zgeoff/pepys/commit/cf391b210f34cb78fbd22182c159339cd190bf0b))

## [0.4.7](https://github.com/zgeoff/pepys/compare/v0.4.6...v0.4.7) (2026-12-09)

### Bug Fixes

- **deps:** update cross-spawn to clear the audit
  ([#412](https://github.com/zgeoff/pepys/issues/412))
  ([c656fe4](https://github.com/zgeoff/pepys/commit/c656fe4f94c9a557e3d1ab66b325503aeff940eb))
- **deps:** update cross-spawn to fix advisories
  ([#411](https://github.com/zgeoff/pepys/issues/411))
  ([9f000d2](https://github.com/zgeoff/pepys/commit/9f000d27d9bd6dcbaecd80ce654518d8c6dd908e))
- **deps:** update wasmtime to v51 to clear rustsec advisories
  ([#413](https://github.com/zgeoff/pepys/issues/413))
  ([418cbbc](https://github.com/zgeoff/pepys/commit/418cbbc56a742d30926f9162f22bb3defc4eb8cd))
- drop stale folders from the verify ignore list
  ([#422](https://github.com/zgeoff/pepys/issues/422))
  ([a881289](https://github.com/zgeoff/pepys/commit/a88128929b73a1873831d7645b24c88c98b4df16))
- **review:** drop the duplicate project-testing rule
  ([#426](https://github.com/zgeoff/pepys/issues/426))
  ([c890092](https://github.com/zgeoff/pepys/commit/c890092c5d0eb6e0020aa6c39d6b2e4376fd9c1a))

## 0.4.6 and earlier

Read the notes of each version up to 0.4.6 on the
[GitHub releases](https://github.com/zgeoff/pepys/releases) page.
