'use strict';
const fs = require('node:fs');
const yaml = require('js-yaml');
const input = JSON.parse(fs.readFileSync(0, 'utf8'));
const origin = yaml.load(input.existing);
const fragment = yaml.load(input.fragment);
if (!origin || typeof origin !== 'object' || Array.isArray(origin) || !origin.version) {
  throw Error('Expected the existing LibreChat YAML configuration');
}
if (Object.hasOwn(origin.mcpServers || {}, 'agent-scheduler')) {
  throw Error('An Agent Scheduler already exists; remove or migrate it explicitly before enabling this package.');
}
origin.mcpServers ||= {};
const entry = fragment?.mcpServers?.['agent-scheduler'];
if (!entry || entry.type !== 'stdio' || entry.command !== 'node' ||
    entry.args?.length !== 1 || entry.args[0] !== '/opt/agent-scheduler/mcp.mjs' ||
    entry.startup !== false || entry.chatMenu !== false ||
    entry.env?.SCHEDULER_CALLER_ID !== '{{LIBRECHAT_USER_ID}}' ||
    entry.env?.SCHEDULER_OWNER_ID !== '${AGENT_SCHEDULER_OWNER_ID}' ||
    entry.env?.BRUNO_SCHEDULE_DB !== '/var/lib/orbit-scheduler/jobs.sqlite' ||
    Object.keys(entry).length !== 6 || Object.keys(entry.env).length !== 3) {
  throw Error('Invalid owner-only Agent Scheduler packaging fragment');
}
origin.mcpServers['agent-scheduler'] = entry;

if (origin.interface?.agentEvents?.use !== true || origin.endpoints?.agents?.events?.enabled !== true) {
  throw Error('Native Agent Events must already be enabled; the installer will not change instance-wide permissions.');
}
process.stdout.write(yaml.dump(origin, { noRefs: true, lineWidth: -1 }));
