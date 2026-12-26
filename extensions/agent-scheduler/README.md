# Agent Scheduler: one-time checks

> **Disabled by default.** The LibreChat app server only wires this add-on (the `/api/schedules/one-time` dashboard routes, the alpha fixed-chat bridge and per-agent `schedule_check` routing) when `AGENT_SCHEDULER_ENABLED=true`. Unset it (or set anything else) to turn the add-on off; set it back to `true` to re-enable. Disabling touches no data: the SQLite database and its rows are kept. Native one-time schedules in Automations are a separate feature and are not affected. To fully stop the old scheduler, also remove the `agent-scheduler` MCP entry from `librechat.yaml` and stop the worker (`npm run worker`).

The scheduler itself is a standalone extension without n8n or browser session tokens. The optional dashboard also uses a small LibreChat frontend and server integration. Keep testing isolated until reviewed.

- Node.js 22.13+ and a private persistent SQLite path (`BRUNO_SCHEDULE_DB`). Use one worker process and do not share this database or MCP instance across users. The MCP process registers no tools and never opens SQLite unless the trusted caller ID matches the configured owner's ID. Use the operator YAML example; a GUI-created MCP entry cannot supply trusted caller identity. No live configuration is installed.
- `npm install`, then run `npm run worker` on a supervised process. Only the worker gets `LIBRECHAT_BASE_URL`, `LIBRECHAT_AGENTS_KEY` (restricted to the staging agent), and `BRUNO_AGENT_ID`. Configure LibreChat's stdio MCP entry to execute `node /absolute/path/mcp.mjs` under a user allowed to use that same private database. Do not advertise the scheduling tools to the unattended agent or to scheduled runs; use a separate check-only agent ID for the worker.
- Call `schedule_check` with a check and an ISO timestamp, for example `2026-12-18T09:00:00+08:00`. Call `disable_schedule` by the returned ID before dispatch to cancel. Disabled rows are retained. Exact duplicate time and prompt reuse a pending ID. One-shot occurrences don't rearm. The worker retries unconfirmed submissions with one idempotency key and recovers after restart; a late worker dispatches overdue work, not at the original wall-clock time.
- Agent Events **fire** opens a new conversation. A terminal delivery receipt is not proof the assistant's answer is correct. Do not enable live until a dummy end-to-end test verifies both the result and destination. Fixed-chat Alpha is documented below; this is not approved for a live rollout.
- Recurring creation stays in native Automations. The local branch supports fixed-chat dispatch behind its own configuration. The schedule route requires a real authenticated user plus scheduling permissions; the Agents API key is not a substitute for that route. Do not copy a browser session or use an admin credential as a shortcut.
- Before rollout: require owner-bound authorization if expanding beyond one owner, cap pending jobs, set retention, test duplicate/expired receipt behavior on the deployed version, and review the fixed-chat permission scope and disabled helper record lifecycle. No production deployment, new schedules or agent config changes are included.

## Agent Builder instruction for schedule confirmations

> When asked to schedule a one-time check, use the date, time and timezone already provided in the conversation. Treat Manila time as Asia/Manila (+08:00). Ask only for a missing or ambiguous detail before calling `schedule_check`. If the tool returns `status: scheduled` and a schedule ID, confirm what was scheduled, the date, local time, and timezone, then stop. Do not show the schedule ID unless the user explicitly asks for it; the tool still returns it for schedule management. Do not ask for information again or treat the same message as a second request. If the tool fails, say what failed and do not claim the job was scheduled.

## Optional One-time dashboard (source build)

The local branch adds **Automations → One-time** beside the native recurring schedules and events. It requires a build from this branch (both app server and frontend); the older `scheduler.2` image and the extension-only release script do not contain this dashboard. The app server needs the extension files available at `/opt/agent-scheduler`. Use the same private volume and `BRUNO_SCHEDULE_DB` as the MCP tool and worker, set `AGENT_SCHEDULER_OWNER_ID` on the app server, and optionally set `AGENT_SCHEDULER_AGENT_LABEL` for the configured worker's agent name. The native Automations/Schedules permissions must also permit access. Turn the dashboard off by removing either app-server setting. No remote API key belongs in the UI or API service configuration for the dashboard.

The dashboard pages through jobs without modifying them. Cancel is atomic for pending jobs only; it does not stop an admitted run or erase history. “Dispatched” does not assert that the agent finished. The dashboard displays the saved destination (Original chat or New chat). The app dashboard routes are disabled if the extension is unavailable. The extension build remains opt-in.

## Local Alpha: destination routing

With per-agent routing enabled, `schedule_check` captures the current eligible chat from the
authenticated request. To confirm new-chat delivery, start a fresh message with
`New-chat reminder:` followed by the reminder request. The model cannot choose a
destination or supply a chat ID. If the current chat cannot be verified, scheduling fails.
Existing jobs keep their saved destination, and installations that still use legacy routing
retain its delivery behavior.

Alpha saves both destination and status in SQLite; the same-chat bridge uses a disabled native helper schedule and admits one manual run. An uncertain fixed submission is not retried. The helper uses native quota and is retained during Alpha. Agent response and destination must be checked separately from dispatch status.
