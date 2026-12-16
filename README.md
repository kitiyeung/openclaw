# the-hardline/openclaw

The organisation's public fork of [OpenClaw](https://github.com/openclaw/openclaw).

- `main` mirrors upstream `main`.
- `nebuchadnezzar` is a gateway's branch: an upstream release plus the fixes it carries.
- `<type>/<slug>` branches are our upstream pull requests; `ci/` and `ci-base/` branches run a
  change through the fork's CI round.
- `fork-ci`, the default branch, holds only `fork-dependency-cache.yml`, which saves the
  dependency caches every CI round restores. GitHub serves a pull request only the caches of its
  own branches and of the default branch.
