/**
 * Master switch for the legacy one-time scheduler add-on (extensions/agent-scheduler:
 * the `schedule_check` MCP tool, the Automations "One-time" dashboard and the
 * alpha fixed-chat bridge). It is OFF unless AGENT_SCHEDULER_ENABLED=true, whatever
 * other AGENT_SCHEDULER_* / BRUNO_* variables are set, so it can be turned back on
 * by setting one variable. Native one-time schedules (an extension of recurring
 * schedules) are unaffected.
 */
function isLegacySchedulerEnabled() {
  return process.env.AGENT_SCHEDULER_ENABLED === 'true';
}

module.exports = { isLegacySchedulerEnabled };
