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

Orbit uses the standard `make release` and AppCtl install/update flow.
`ORBIT_BUILD_ONLY=1` builds and tests locally without publishing. After
installing or updating with AppCtl, run the usual `librechat up` for the whole
stack. The launcher uses the main LibreChat YAML and starts the worker as part
of the same Compose project. It may use sudo once to update a protected main
YAML or prepare the packaged API log directory.

For a fresh installation, enable Native Agent Events and the schedules
`use`, `create`, `fixed`, and `fixedDispatch` settings in the main YAML
according to your instance's access policy. Configure shared Redis streams or
explicitly set `SCHEDULES_SINGLE_PROCESS=true` for a single API replica. Create
a dedicated LibreChat Agent API key for the scheduler owner through LibreChat.
Keep the following in the Docker operator's normal launcher environment, as
with the optional Playwright overlay:

- `LIBRECHAT_ORBIT_ENABLED=1`
- `LIBRECHAT_ORBIT_OWNER_ID` and `LIBRECHAT_ORBIT_WORKER_KEY_ID` with the owner
  and key record IDs, respectively.
- `LIBRECHAT_ORBIT_WORKER_ENV` pointing to a private file (mode `0600` or
  `0640`) containing only `LIBRECHAT_AGENTS_KEY=<your key>`. The file is used
  by the worker, so keep the secret out of the main LibreChat env file.
- Optionally, `LIBRECHAT_ORBIT_API_PORT` for an internal API port other than
  3080 and `LIBRECHAT_ORBIT_JOBS` for a private directory owned by the API
  UID/GID. The default is `~/.local/share/librechat/orbit-scheduler/jobs`.

Run `librechat up`. The launcher adds the packaged owner-only MCP entry to
the main YAML. Assign that MCP to the conversational agent in Agent Builder.
The package does not enable native permissions or assign tools to agents.
Keep the same launcher settings for `pull`, `restart`, and `down`. To turn off
a fresh opt-in, first remove the tool from agents and run `librechat down`
with the existing settings. Then unset `LIBRECHAT_ORBIT_ENABLED` before the
next `librechat up`. Keep the jobs directory if you plan to re-enable it.

An Orbit.3 scheduler overlay opts the existing stack in automatically. The
launcher keeps its queue, credential, worker settings, and legacy delivery
agent. Supply `LIBRECHAT_ORBIT_WORKER_KEY_ID` with the record ID for the
existing worker credential to enable per-agent routing. Jobs without an
originating agent still use the old delivery agent. If the previously active
YAML and the main YAML differ beyond the managed MCP entry, startup refuses
the migration. Reconcile the settings in the main YAML and run `librechat up`
again. A custom scheduler entry is never replaced.

The legacy overlay and generated YAML remain available for an AppCtl rollback.
Before rolling back to Orbit.3, stop creating per-agent jobs and let any pending
per-agent jobs finish. Orbit.3 cannot honor their destination or originating
agent. Then install the pinned Orbit.3 package and run `librechat up`. Leave the
SQLite directory in place. Legacy jobs can still be handled by the original
worker after rollback.
