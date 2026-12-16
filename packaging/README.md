# Packaging

This directory contains the files and metadata required to build and install
the application on a local machine or a remote server.

## Quick Start

For a new application, copy this `packaging/` directory into the application
repository and configure `package.json`.

Install from the package manifest:

```sh
appctl app install --manifest-file /path/to/app/packaging/package.json --target local
```

Install on a remote SSH target:

```sh
appctl app install --manifest-file /path/to/app/packaging/package.json --target remote --ip user@example.com
```

`appctl` reads `package.json` and installs the payload directly by default.
Use `--mode portable` if you want a generated installer artifact.

For an existing application, copy only a selected template file without
replacing the whole packaging directory:

```sh
appctl package-template cp --path /path/to/app --file release.json
```

The `--file` option may be repeated. Without `--file`, the complete template
is copied as before. When adding `release.json` to an existing application,
add its payload entry to the existing `package.json` explicitly.

## Manifest

`package.json` defines the package identity and files to install.

```json
{
  "app-name": "paperless-ngx",
  "bin-name": "paperless",
  "payload": [
    {
      "source": "docker-compose.yml",
      "target": "/opt/paperless-ngx/docker-compose.yml",
      "mode": "0644"
    },
    {
      "source": "release.json",
      "target": "/etc/paperless-ngx/release.json",
      "mode": "0644",
      "owner": "root",
      "group": "paperless-ngx",
      "idempotent": false
    },
    {
      "source": ".env.example",
      "target": "/etc/paperless-ngx/.env",
      "mode": "0640",
      "owner": "root",
      "group": "paperless-ngx",
      "idempotent": true
    },
    {
      "source": "bin/{bin-name}",
      "target": "/usr/local/bin/{bin-name}",
      "mode": "0755"
    }
  ]
}
```

- `app-name`: package identity and the remote temporary directory name.
- `bin-name`: binary name used by payload entries such as `../bin/{bin-name}`.
- `payload`: files included in the installer.
- `source`: path relative to `packaging/`.
- `target`: destination path on the installed machine. Absolute paths are
  supported, and `~`, `$HOME`, or `${HOME}` may be used for user-home targets.
  The recommended application environment location is `/etc/{app-name}/.env`.
- `mode`: installed file mode, written as a string such as `"0644"`.
- `owner`: optional installed-file owner, for example `"root"`.
- `group`: optional installed-file group, for example `"let-projects"`.
- `idempotent`: optional. When `true`, an existing target file is kept instead
  of overwritten, while configured mode and ownership are still enforced.
- `output`: optional. Required only for `--mode portable`, where it defines the
  generated installer path relative to `packaging/`.

`{app-name}` and `{bin-name}` are supported in `source`, `target`, `owner`, and
`group` values.
When a target uses `~`, `$HOME`, or `${HOME}`, the installer resolves it
against the invoking user's home directory even when `sudo` is used.

## Build First

`appctl app install` does not build or generate payload files for you.
Every file referenced by `payload[].source` must already exist before install.

## LibreChat YAML configuration

The package installs `librechat.yaml` to `/etc/librechat/librechat.yaml` only
when that file does not already exist. The Compose override mounts it read-only
at `/app/librechat.yaml`; the `librechat` launcher loads both the base Compose
file and that override. Existing operator configuration is preserved on package
updates. The launcher also adds the environment file's group to the API
container, allowing it to read the root-owned `0640` environment file without
making secrets world-readable.

`LIBRECHAT_CONFIG_FILE` in `/etc/librechat/.env` can select another host path.
Keep secrets in the environment file and reference them from YAML rather than
putting secret values in the packaged config.

The packaged config enables manually managed memories. Automatic memory
extraction remains opt-in and needs an explicit `memory.agent` configuration.
After changing Compose mounts, apply them with `librechat up api` so Docker
recreates the API container.

### Server version detection

The launcher reads `version` from `/etc/librechat/release.json` and passes it
to the API as `BUILD_BRANCH`. Keep that version aligned with the API image.
This lets `/api/config` report the release tag even for images built without
Git metadata, so mobile clients can detect support for features such as
project folders. Build information must not be disabled with
`interface.buildInfo: false` in `librechat.yaml`.

`docker-push.sh` also embeds the source commit, release tag and UTC build date
in new API images through the Dockerfile's existing `BUILD_*` arguments.

After installing updated packaging, run `librechat up --no-deps api` with
the deployment's usual environment (including `LIBRECHAT_PLAYWRIGHT_ENABLED=1`
if used). A restart alone does not apply changed container environment
variables. Check `/api/config` for `buildInfo.branch` matching the release
tag, then fully close and reopen the mobile app. Project folders appear in
its Projects tab, not inline above chat history.

Typical flow:

```sh
make build-go
appctl app install --manifest-file /path/to/app/packaging/package.json --target local
```

If your manifest includes a binary payload such as `bin/{bin-name}`, place the
launcher at `packaging/bin/{bin-name}` before building the installer.

## Portable Mode

When you need a standalone installer that can be copied and run without
`appctl`, use portable mode:

```sh
appctl app install --manifest-file /path/to/app/packaging/package.json --mode portable --target remote --ip user@example.com
```

Portable mode requires `"output"` in `package.json`. The generated artifact is
written to that path, for example `packaging/dist/install.sh`. It embeds only
the files declared in `payload`; it is not necessary to copy a separate ZIP
file to a remote server.

The artifact includes the `.env` file when it is in `payload`. Treat
`packaging/dist/install.sh` as secret-bearing data: do not commit it or share
it through an untrusted channel.

The generated template also includes `release.json`. Replace its example
image references for each application release. The installer replaces this
non-secret file on upgrades and downgrades, while preserving the secret `.env`.

For production environment files under `/etc`, use explicit ownership:

```json
{
  "source": ".env.example",
  "target": "/etc/let-projects/.env",
  "mode": "0640",
  "owner": "root",
  "group": "let-projects",
  "idempotent": true
}
```

The installer creates the system group and adds the invoking deployment user
to it when needed. Start a new login session after installation so the group
membership is active. Runtime commands should be run without `sudo`, allowing
Docker to use that user's registry credentials.

On a remote install, the artifact is copied to:

```text
/tmp/<app-name>/install.sh
```

It is removed after the installer finishes.

## Optional Playwright public website reader

The installer includes the Playwright overlay and a LibreChat YAML snippet
but leaves the add-on off by default. Use it first on a private staging
instance. It does not overwrite your existing YAML.

1. If Playwright is not already registered, merge
   `/opt/librechat/playwright.librechat.yaml.example` into
   `/etc/librechat/librechat.yaml`, preserving all existing keys and entries.
2. Export `LIBRECHAT_PLAYWRIGHT_ENABLED=1` once in the launcher environment
   (for example, your Bash startup file). Run `librechat up` to apply the
   overlay; a restart alone cannot add Compose services. Keep the same flag
   for pull, up, restart, and down. The previous per-origin allowlist and
   external proxy settings are no longer needed by this public reader.
3. In Agent Builder, add **Playwright** to a private agent. Ask it to open a
   public URL and explain the page. There is no per-site registration and
   no MCP URL to paste in Agent Builder. Do not share the agent more widely
   until you have reviewed access in your deployment.

The browser only exposes open, snapshot, and close. It has no downloads,
existing browser login, site JavaScript, or form tools. Sites that require
JavaScript, block automated browsers or only support IPv6 may not work.
Public IPv4 HTTP(S) on standard web ports is routed through the bundled
proxy. The proxy rejects nonpublic DNS results, checks each new destination,
and connects to the exact checked address. The browser has no default
external route and is not on LibreChat’s data network. No browser, gateway,
or proxy port is published. Prompt or page content must not be treated as
permission to take actions, enter credentials, or follow instructions from a
site. This add-on is not intended to be a public, shared browsing service.

To disable, stop and remove `playwright-gate`, `playwright-mcp`, and
`playwright-public-proxy` with the opt-in overlay still loaded, remove the
Playwright YAML entries, then start LibreChat with the opt-in unset.

### Opt-in Orbit one-time scheduler

Orbit uses the normal `make release` flow: publish the versioned image, then
publish the pinned and default AppCtl installer under `librechat`. This does
not install anything on running hosts. Set `ORBIT_BUILD_ONLY=1` to skip both
publications while building and testing locally.

The installer is not run by a normal LibreChat upgrade. Existing installs keep
the same app, data, and service identity. The revised package installs
`orbit-scheduler-setup` and adds `librechat scheduler` commands.

1. Verify native Agent Events already works, and create an owner-controlled
   check-only Agent with a dedicated Agent Events key. Do not grant that agent
   scheduling tools or unnecessary connectors. Note your LibreChat user ID,
   the check-only agent ID, and the API's container UID, GID, and internal
   port from the running installation.
2. As the usual Docker operator, run
   `librechat scheduler install --owner USER_ID --agent AGENT_ID --port PORT`.
   It prompts for local sudo and then privately for the worker key. It uses the local Orbit image,
   merges the packaged owner-only YAML fragment into a copy of your current configuration,
   and writes the Compose
   fragment, key file, and persistent job directory under
   `/etc/librechat/orbit-scheduler`. It then automatically recreates only the API
   and starts the worker. It does not restart MongoDB, widen native Events
   permissions, overwrite the original YAML, or replace existing jobs. Include
   the usual `LIBRECHAT_PLAYWRIGHT_ENABLED=1` setting on deployments that use it.
   For a prepare-only run, call `sudo orbit-scheduler-setup` with the explicit
   `--uid` and `--gid` of the API, then use `librechat scheduler up` when ready.
3. In Agent Builder → Tool Library → MCP, add the scheduler
   to an owner-controlled conversational agent. First verify a dummy schedule
   actually delivers; merely seeing an ID or a job row is not sufficient.
   This initial installer uses new-chat delivery via the dedicated check-only
   agent. It does not enable Alpha's fixed original-chat bridge.

`librechat scheduler stop` stops dispatch but keeps pending jobs and leaves the
tool listed. For a full disable, remove the tool assignment first, stop the
worker, disable the overlay by renaming only `compose.json`, and recreate just
the API with `librechat up --no-deps api`. Keep the jobs directory. Before a
non-Orbit rollback, disable the overlay. When editing the main LibreChat YAML
later, apply the same edits to the generated scheduler copy while the overlay
is enabled; it is the active config and is intentionally not regenerated
automatically. No key belongs in Git, shell arguments, or chat.

#### Single main YAML (Alpha opt-in)

For a fresh Alpha scheduler install, merge the bundled
`/opt/librechat/librechat.agent-scheduler.yaml` entry into the existing
`mcpServers:` section of `/etc/librechat/librechat.yaml`. Do not add a second
`mcpServers:` section. The normal Agent Events prerequisite still applies.
Use the scheduler install command with `--canonical-yaml` and the current
owner/agent/port arguments to retain the legacy delivery mode while using
only the main YAML. The main file must already contain the exact bundled
entry; the installer validates it and does not rewrite it. Subsequent YAML
edits go in that main file and take effect on normal reload/recreate.

When testing a build that contains authenticated per-job routing, also use
`--per-agent --worker-key-id KEY_RECORD_ID` with `--canonical-yaml`. For a
fresh per-agent install no `--agent` argument is needed. Before preparing
this mode, the main YAML must have `interface.schedules.use`, `create`,
`fixed`, and `fixedDispatch` enabled. Native scheduling also needs shared Redis
streams, or explicitly `SCHEDULES_SINGLE_PROCESS=true` for a verified
single API replica. The installer does not change these deployment settings
or grant MCP access to the worker. The worker key must
be a dedicated LibreChat Agent API key for the configured owner. The record
ID is **not** the key. Enter the secret only at the private terminal prompt.
The Compose overlay does not contain the secret and the API does not get
the worker credential via its environment. This does not enable or change
any non-owner permissions.

To switch an older bundle to the main YAML without moving pending jobs,
merge the active settings and bundled entry into the main file first, then
run `librechat scheduler use-main-yaml`. The helper refuses to switch if the
main and previously active generated YAML still differ semantically. It
preserves the existing SQLite directory, key, worker settings, and old YAML,
and saves `/etc/librechat/orbit-scheduler/compose.json.legacy` for rollback.
Review the result, then run `librechat scheduler up` (with the usual
Playwright environment flag where applicable). This migration changes only
the config source, not the worker's delivery mode, unless you explicitly
add `--per-agent --worker-key-id KEY_RECORD_ID` to `scheduler use-main-yaml`.
That opt-in uses the existing worker key and retains the legacy agent for
jobs created before per-agent routing. To roll back, restore that
Compose backup as `compose.json`, retaining root ownership and modes, and
run the same scheduler up command. Do not remove the scheduler job directory.
