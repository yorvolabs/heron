# Getting help

- **Documentation:** start with the [README](README.md) and the guides in [docs/](docs/).
- **Bugs:** if something doesn't work as documented, [open an issue](https://github.com/yorvolabs/heron/issues/new/choose) with the steps to reproduce it.
- **Feature requests:** open an issue describing the problem you want to solve, such as a checkout step, or a store platform Heron doesn't cover yet.
- **Security issues:** follow the [security policy](SECURITY.md); don't open a public issue.

Heron is young and maintained by a small team, so answers can take a few days.

## What Heron runs on

| | Supported | Tested |
|---|---|---|
| Platforms | Shopware 6.6 and 6.7, stock storefront | 6.6.10.6 and 6.7.2.2 ([details](docs/platforms/shopware.md)) |
| Node.js | 22 or later | 22 |
| Operating system | Where Playwright 1.65.2's Chromium runs: Debian 11 to 13, Ubuntu up to 26.04 | Debian 12, in a container |

On another system, run Heron in a Debian container ([CI](docs/ci.md)). Ubuntu, macOS and Windows aren't tested.

## Before you open an issue

Include `heron --version`, the store's platform and its version, the output of the run, and the part of `heron.yml` that matters, **without passwords**. Don't attach screenshots of a store with real customers' data.
