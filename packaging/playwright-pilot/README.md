# Local Playwright MCP pilot

This fixture uses a separate Compose project, a fresh in-memory MongoDB,
Microsoft Playwright MCP and a deterministic OpenAI-compatible test endpoint.
No real model key, production data, browser login or live website is required.
The model fixture only chooses tools. LibreChat's actual agent and MCP client,
Playwright's actual browser, and the demo page provide the evidence.

Only port 18380 on host loopback is published. The demo and browser ports
are not published. The browser and database have separate internal networks,
and only the API joins the bridge that publishes localhost. The browser network
has no MongoDB member. The browser is configured for disposable sessions
and to visit only the deliberate demo origin; the Playwright origin option is
not a security boundary. These are test constraints, not a production design.

From this directory, using the local Docker Desktop context:

```sh
export PILOT_LIBRECHAT_IMAGE=asia-southeast1-docker.pkg.dev/myassistant-440206/docker-repo/librechat-api:v0.8.9
export PILOT_PLAYWRIGHT_IMAGE=mcr.microsoft.com/playwright/mcp@sha256:2dfc17e08e8db54678ec965ce9ffb4100be0aa68135774d761bac9035ceb6668
docker --context desktop-linux pull --platform linux/amd64 "$PILOT_LIBRECHAT_IMAGE"
docker --context desktop-linux pull "$PILOT_PLAYWRIGHT_IMAGE"
docker --context desktop-linux compose -p atlas-librechat-pw config -q
docker --context desktop-linux compose -p atlas-librechat-pw up -d --pull never
node smoke.mjs
docker --context desktop-linux compose -p atlas-librechat-pw down
```

Open http://localhost:18380/ for the throwaway local instance. Run smoke.mjs
only against this exact reserved pilot endpoint. It registers the synthetic
test account and creates the private pilot and control agents. In a regular
chat, choose the Pilot Fixture model and select Playwright from the MCP picker.
The picker exposes the server's available tools; use it only inside this isolated pilot.
This pilot continues to use the verified v0.8.9 runtime image.

For a later deployment review, reuse only the Compose service and MCP settings,
not the fixture auth, MongoDB, model or networking. No files used by the
packaged installer or existing server config are replaced by this pilot.

## Verified on the MacBook

The exact packaged LibreChat API v0.8.9 ran as linux/amd64 on Apple Silicon;
the browser container ran natively as linux/arm64. In the local LibreChat UI,
Bruno Test called the real MCP tools and displayed
`PILOT PASS: Local preview: Atlas QA 42`. A control agent had no browser tools;
a second synthetic user was denied access to the private test agent. A probe on
the browser network could not reach the database. These results do not certify
production tenant isolation. For a shared rollout, enforce a server-side tool
allowlist and exclude arbitrary code execution, and enforce browser egress
and identity/session isolation outside the model.

To repeat the rollback test while the pilot is up, stop only `playwright-mcp`
in this Compose project and run `node smoke.mjs --rollback`. LibreChat should
still respond using the control agent, without a browser.
