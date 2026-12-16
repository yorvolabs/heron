# Contributing to Heron

Thank you for helping. Heron tells people whether their store still sells, and can place real orders, so every change is held to two bars: it never places an order without permission, and a failure it reports is never blamed on the store without proof.

Security issues: please don't open a public issue or pull request, see [SECURITY.md](SECURITY.md).

## Setting up

Everything runs in Docker, from `src/`: Node.js, the browser, and two Shopware stores to test against.

```sh
cd src
docker compose run --rm heron npm ci
docker compose run --rm heron npm run build
docker compose run --rm heron npm run typecheck
docker compose run --rm heron npm test
```

To run Heron against a real store:

```sh
docker compose up -d --wait shopware66        # or shopware67; the first start takes a few minutes
docker compose run --rm -e HERON_BASE_URL=http://shopware66 heron node packages/cli/dist/index.js run
```

The stores are local and disposable: Heron may place orders there. Remove everything afterwards with `docker compose down -v --remove-orphans`.

## The checks

- **`checks/run.sh 66`** (or `67`) runs Heron against that store as it is, then after breaking it in ten ways, each undone after it, and checks that each fails with the right cause and exit code. Then it checks, in twelve cases, that no order is placed without permission, including with each of Heron's protections removed in turn. A second number sets how many checkouts come first (`checks/run.sh 66 20`). It needs about 10 GB of disk.
- **`checks/package.sh`** packs Heron as npm would publish it, installs it in clean containers, globally and next to another Playwright version, and runs it.
- **`checks/shipped.sh 66 0.1.0`** (or `67`) installs a published version from the npm registry in a clean container, checks its signatures and the upgrade from the version before it, and runs it against that store: without and with order permission, against an unreachable store, and with a wrong setting. Check out the version's tag first, so that the store matches it.

Every pull request runs the unit tests and both checks on both stores. Before a release, CI runs them by hand with 20 checkouts on each store.

## What a change needs

- **Tests that fail without it.** For a change to how Heron decides a cause, a test for each cause it could be confused with. For anything near orders, a case where the order must be held back.
- **Selectors from a real store.** A selector is checked on the store versions its platform's page names ([Shopware](docs/platforms/shopware.md)), never taken from memory or documentation. Say which version you checked it on.
- **No order without permission.** Nothing may send an order request to a host `placeRealOrdersOn` doesn't list, before the order step, or twice. `checks/run.sh` proves it; extend it if your change adds a way an order could leave.
- **No secrets in output.** A password in `baseUrl` never appears in output, errors or reports.
- **No setting ignored silently.** A new setting is checked, refused when unknown or invalid, and documented in [docs/configuration.md](docs/configuration.md).
- **Steps with lasting effects are never repeated.** Only a step without lasting effects may be marked as repeatable, and a pass after a repeat is reported as flaky.
- **The docs**, in `docs/` and the README, when what Heron does, reads or reports changes, and an entry in [CHANGELOG.md](CHANGELOG.md).
- **The module boundaries.** `cli` uses `core` and `reporter`; `core` uses `recipes` and `engine`; `engine` uses `adapters`; only `engine` and `adapters` use Playwright; `reporter` sees result types only.

## Before you open a pull request

- Tests cover the change, and a fix has a test that fails without it.
- Build, typecheck and tests pass in the container.
- What Heron does, reads or reports is documented in `docs/`.
- Commits on a branch are free-form, since they're squashed away. `Co-authored-by` is the only trailer, for a human co-author.

## Pull requests

Pull requests are squashed: the title becomes the commit's subject on `main`, followed by `(#N)`, and the description becomes its body. Write both for the change as a whole, never by copying the branch's commit messages.

**The title** is `<Verb> <what changes>`:
- It starts with an imperative verb, capitalized, e.g. Add, Fix, Refuse, Let, Make, Move, Remove, Rename, Read, Run, Show, Keep.
- It names one change, as whoever uses it sees it. No colon, no semicolon and no list of several changes: if it needs a list, the title is the umbrella and the list goes under "What changes".
- At most 72 characters, with no trailing period, no `feat:`-style prefix, no product name and no version. Only Dependabot's `chore:` stays, so dependency updates can be filtered.
- A release's pull request is titled exactly `Release X.Y.Z` (or `Release X.Y.Z-rc.N`), and the one that moves `main` on to the next minor exactly `Start X.Y`.

Good: "Refuse a release whose tag isn't signed". Not: "feat: release tags are checked", "Releases: signed tags, checksums and docs".

**The description** has exactly these sections, in this order, and nothing before, between or after them (the template has them):
- `## Why`: one to three sentences about the problem, for whoever uses it.
- `## What changes`: one behavior per bullet. A breaking change is the first bullet, starting "Breaking:".
- `## Tested`: what ran, then `NOT RUN: <what>, because <why>` for anything that didn't.
- `## Refs`: public links only (issues, pull requests, published advisories, RFCs, upstream docs). Leave the section out when there are none.

A release's pull request uses the same sections: "Why" is `Release X.Y.Z.`, and "What changes" has one bullet per changelog heading.

**Nothing internal in public text.** Titles, descriptions, commit messages, branch names, tag messages, release notes and the changelog say what the code changes and why, for a reader outside the project. They carry no internal tracking codes or decision numbers, no names of who decided, reviewed or approved what, and no paths outside the repository.

**Before you send it, check:**
1. Does the title start with an imperative verb?
2. Does the title name one change, with no colon or list?
3. Is it 72 characters or fewer, with no prefix and no trailing period?
4. Does the description have exactly Why, What changes, Tested and (when there are any) Refs, in that order, and nothing else?
5. Is there nothing internal in either?

If the branch gains commits after the pull request is opened, update the title and description so they still describe the whole change.

**Branches** are `<kind>/<slug>`, where the kind is one of `feat`, `fix`, `docs`, `chore`, `ci` or `security`, and the slug is lowercase with hyphens and describes the change, with no internal code. A release is prepared on `chore/release-X.Y.Z`. `release/X.Y` is reserved for maintenance branches.

**A fix of an embargoed vulnerability** is developed in the repository's private security advisory fork, never on a public branch. Until the advisory is published, its title, description and branch describe the change neutrally: no advisory ID, and no description of the exploit. The changelog's Security entry and the advisory ID are added at the release.

## Releases

- **A release tag** is `vX.Y.Z` or `vX.Y.Z-rc.N`, and nothing else. It's annotated, signed with SSH (`git tag -s v0.1.0 -m "Heron 0.1.0"`), on a commit of `main` that passed CI. The [release workflow](.github/workflows/release.yml) refuses any other tag, and one that isn't signed by a key in [`.github/release-signers`](.github/release-signers) as `main` lists it, in a job of its own before any step that can publish. Changes to that file and to the workflows need the maintainer's review ([`CODEOWNERS`](.github/CODEOWNERS)).
- **What ships is checked before and after it's published.** The workflow waits for CI on `main` to pass for the tag's commit, packs the package, installs and runs it in clean containers, then publishes that same tarball to npm with provenance. Then it installs the published version from the registry and runs it against both stores ([`shipped.yml`](.github/workflows/shipped.yml), read-only). Only if that passes does it make the GitHub release, with the tarball, its SBOM and both stores' logs.
- **If the published version fails on the stores,** it stays on npm but gets no GitHub release, and the next release is a new candidate. If that happens to a final release, `latest` points at it until a fixed release is published, and the maintainer deprecates it with `npm deprecate`.
- **A candidate first.** Every release starts as `X.Y.Z-rc.N`, published under npm's `next` tag. The final release is cut from the same code as the last candidate, and published under `latest`.
- **Before 1.0,** a minor may break things, and a patch only fixes. The changelog says what to change.

[`CHANGELOG.md`](CHANGELOG.md) has one section per release, newest first, headed `## X.Y.Z (YYYY-MM-DD)`. The pull request titled `Prepare X.Y.Z` adds it, and the release workflow refuses a version without one. The GitHub release is titled `Heron X.Y.Z`, with the version's section as its notes, and is marked a pre-release for an `-rc.N`.

## Code of conduct

Everyone taking part follows the [code of conduct](CODE_OF_CONDUCT.md).
