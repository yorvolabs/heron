# Running Heron in CI

Heron is made to run right after a deployment, in the same pipeline: deploy, then check that customers can still buy.

## What every pipeline needs

1. **A Debian container** with Node.js 22, such as `node:22-bookworm-slim`. That's how Heron is tested. Playwright 1.65.2's Chromium also runs directly on Ubuntu up to 26.04, but the container works on any runner, and as root it can install the browser's system libraries.
2. **Heron at a fixed version**, and the browser that goes with it.
3. **The store's address**, from the file or from `HERON_BASE_URL`.
4. **The report folder kept** when a run fails, for its screenshots. Keep it private: screenshots can show customer data.

Act on the exit code: 0 passed, 1 a scenario failed, 2 the settings are invalid, 3 nothing could be checked. See [Results](results.md#exit-codes).

## GitHub Actions

```yaml
name: Check the store

on:
  workflow_run:
    workflows: [Deploy]     # your deployment workflow
    types: [completed]

permissions:
  contents: read

jobs:
  heron:
    if: github.event.workflow_run.conclusion == 'success'
    runs-on: ubuntu-26.04
    container: node:22-bookworm-slim
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@v7            # for heron.yml; better pinned by its commit
      - name: Install Heron and its browser
        run: |
          npm install -g @yorvolabs/heron@0.1.0-rc.1
          npx -y playwright@1.65.2 install chromium --with-deps
      - name: Check the checkout
        env:
          HERON_BASE_URL: ${{ vars.STORE_URL }}
        run: heron run
      - name: Keep the screenshots of a failure
        if: failure()
        uses: actions/upload-artifact@v7     # better pinned by its commit
        with:
          name: heron-report
          path: heron-report
          retention-days: 7
```

- Artifacts of a public repository can be downloaded by anyone. If the repository is public, leave out the last step, or turn screenshots off with `--no-screenshot`.
- A store behind a password belongs in a secret, not in `vars`.

## GitLab CI

```yaml
heron:
  stage: verify             # a stage after the deployment
  image: node:22-bookworm-slim
  variables:
    HERON_BASE_URL: $STORE_URL
  script:
    - npm install -g @yorvolabs/heron@0.1.0-rc.1
    - npx -y playwright@1.65.2 install chromium --with-deps
    - heron run
  artifacts:
    when: on_failure
    paths: [heron-report/]
    expire_in: 7 days
```

## Faster runs

Installing the browser's system libraries takes about a minute on every run. To save it, build an image once, with Heron and its browser in it:

```dockerfile
FROM node:22-bookworm-slim
RUN npm install -g @yorvolabs/heron@0.1.0-rc.1 \
 && npx -y playwright@1.65.2 install chromium --with-deps
```

and run `heron run` in it. Rebuild it when you update Heron, with the Playwright version the new release names.

## Staging and production

One `heron.yml` can check several stores: set `HERON_BASE_URL` per pipeline or environment. Only the hosts in `placeRealOrdersOn` get real orders, so a production store, left out of the list, is checked up to the order button. See [Orders](orders.md).
