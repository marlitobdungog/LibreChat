# Scheduler variant release
Run `make release SCHEDULER_IMAGE_TAG=v0.8.12-scheduler.1` from the clean isolated branch. The script pins the published LibreChat base digest, adds scheduler files and dependencies to /opt/agent-scheduler, tests the Linux image, and pushes only the new tag. It does not change the default release path or publish a main appctl catalog installer.

For a separate staging instance, select the pinned scheduler image as API in its own release/Compose config and pull it. Register the stdio MCP entry with command node and args [/opt/agent-scheduler/mcp.mjs]. Run the worker from the same image with command [node, /opt/agent-scheduler/worker.mjs]. Both must mount the same private staging data directory and run under the same UID/GID, with the same BRUNO_SCHEDULE_DB path. Supply the staging HTTPS origin and restricted staging Agents API key only to the worker. If adapting the archive Compose examples, change the worker image to the derivative, use /opt/agent-scheduler as its working directory, and omit both source-code bind mounts.

Do not point it at the live Bruno chat. Test one dummy run and cancellation on staging; the one-time trigger opens a new chat.
