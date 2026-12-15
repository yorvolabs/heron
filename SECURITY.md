# Security policy

Heron drives a real browser through a real store's checkout, and can place real orders, so we treat reports about it with priority.

## Reporting a vulnerability

**Please do not report security vulnerabilities through public GitHub issues, discussions or pull requests.**

Report them privately through GitHub instead:

1. Go to the [Security tab](https://github.com/yorvolabs/heron/security) of this repository.
2. Click **Report a vulnerability**.
3. Describe the issue. Include as much of the following as you can:
   - Heron's version (`heron --version`), Node.js's version, and the store's platform and its version;
   - the relevant part of `heron.yml`, without passwords;
   - steps to reproduce;
   - the impact: what happened that shouldn't have.

Only the maintainers can see your report.

If you can't use GitHub, email [security@yorvolabs.com](mailto:security@yorvolabs.com) with the same details instead.

## What happens next

- We acknowledge your report within **3 working days**.
- We confirm or rule out the issue, and keep you updated while we work on a fix.
- We aim to release a fix within **90 days** of the report, much sooner for anything that places an order without permission or exposes a secret.
- Once a fix is released, we publish a security advisory, and credit you unless you prefer to stay anonymous.

## Good-faith research

We don't take legal action against you, or ask anyone else to, for security research that follows these rules:

- Report what you find to us privately first.
- Test against your own stores only.
- Access only what you need to show the problem. Don't keep, change or share other people's data.
- Give us reasonable time to fix the issue before you publish, normally 90 days. We'll agree a date with you.

If you're not sure whether something is covered, ask us at [security@yorvolabs.com](mailto:security@yorvolabs.com) before you test.

## What counts

Heron promises a few things that a vulnerability would break. Report it if Heron:

- **places an order it had no permission for:** on a host `placeRealOrdersOn` doesn't list, before the order step, or more than once in a scenario (see [Orders](docs/orders.md));
- **shows a secret:** a password from `baseUrl` or `HERON_BASE_URL` in its output, its errors or its report;
- **runs code it shouldn't:** for example because of what a `heron.yml` or a store's page contains.

A store that's broken, or a selector that doesn't fit a theme, is a bug, not a vulnerability: [open an issue](https://github.com/yorvolabs/heron/issues/new/choose). Vulnerabilities in a store platform, Playwright or Chromium belong to those projects. If you're not sure where an issue belongs, report it here and we'll help route it.

## Supported versions

Until 1.0, security fixes go into the latest release only: update to it. After 1.0, the latest minor version receives security fixes, and the previous minor receives them for six months after its successor is released.

Each release is published to npm from this repository's release workflow, for a tag signed by a maintainer, with [provenance](https://docs.npmjs.com/generating-provenance-statements): `npm audit signatures` checks it after you install.
