# Team chat (`/agents`) API list for the mobile app

The web team view reads only existing endpoints plus two small additions (marked **new**).
All calls need the usual `Authorization: Bearer <access token>` header and a browser-like
`User-Agent`, as for the rest of the API (a non-browser agent is refused as "Illegal request").
The web client is the reference: `client/src/components/Team/` and `packages/chat/src/core/transport/backend.ts`.

## Teammates
- `GET /api/agents?requiredPermission=1` : the agents the user can message. Each item has
  `id`, `name`, `description`, `avatar.filepath`, `conversation_starters`, `isEditable`, and
  **new** `mcpServerNames` (names of the MCP servers the agent uses; `tools` is still withheld
  from the list). Page with `after` / `has_more`.

## Chats with one teammate
- `GET /api/convos?agentId=<id>&sortBy=updatedAt&sortDirection=desc&limit=20[&cursor=]` :
  **new** `agentId` filter. `limit=1` gives the latest chat; the response is
  `{ conversations, nextCursor }`.
- `GET /api/messages/<conversationId>` : the messages of a chat.

## Sending a message
- `POST /api/agents/chat/agents` starts or continues a run (route `POST /api/agents/chat/:endpoint`).
  A new chat sends `conversationId: "new"` (or none) and `agent_id`; the payload and the
  generation-protocol headers are built in `createChatBackend` (`packages/chat/src/core/transport/backend.ts`).
- `GET /api/agents/chat/stream/<streamId>` : server-sent events for a run; resumable.
- `GET /api/agents/chat/status/<conversationId>` : whether a run is active, to resume after a reconnect.
- `POST /api/agents/chat/abort` : stop a run.

## Status and "sign in again"
- `GET /api/mcp/connection/status` : per-server `connectionState` and `authorizationState`.
  A teammate "needs your help" when a server in its `mcpServerNames` is `needs_authorization`,
  `needs_configuration` or in `error` (see `client/src/hooks/MCP/connection.ts`).
- `POST /api/mcp/<serverName>/reinitialize` : reconnect. If the answer has `oauthRequired` and
  `oauthUrl`, open that URL in the system browser, then poll the status endpoint above.

## Check-ins and profile
- `GET /api/schedules` : schedules (`agent_id`, `name`, `enabled`, `nextRunAt`) for "Checks in".
- `GET /api/schedules/runs?limit=&before=` : the check-ins feed, newest first
  (`{ runs, next }`; each run has `scheduleId`, `status`, `firedAt`, `conversationId`).
  Both need schedules to be turned on (`interface.schedules`).

## Not in yet
- Unread counts (plan item B3) and one combined `GET /api/agents/team` call (B2).
