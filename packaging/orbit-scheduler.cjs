'use strict';
const fs = require('node:fs');
const { isDeepStrictEqual } = require('node:util');
const yaml = require('yaml');

class ConfigError extends Error {}

try {
  const { main, previous, fragment, perAgent } = JSON.parse(fs.readFileSync(0, 'utf8'));
  const doc = yaml.parseDocument(main);
  const config = doc.toJS();
  if (doc.errors.length || !yaml.isMap(doc.contents) || !config?.version ||
      (doc.has('mcpServers') && !yaml.isMap(doc.get('mcpServers', true)))) {
    throw new ConfigError('Expected a LibreChat YAML mapping with a valid mcpServers mapping.');
  }
  const entry = yaml.parse(fragment).mcpServers['agent-scheduler'];
  const current = config.mcpServers?.['agent-scheduler'];
  if (doc.hasIn(['mcpServers', 'agent-scheduler']) && !isDeepStrictEqual(current, entry)) {
    throw new ConfigError('The main YAML has a custom agent-scheduler entry. Review it before enabling Orbit.');
  }
  if (config.interface?.agentEvents?.use !== true ||
      config.endpoints?.agents?.events?.enabled !== true) {
    throw new ConfigError('Enable native Agent Events in the main YAML before enabling Orbit.');
  }
  if (perAgent && !['use', 'create', 'fixed', 'fixedDispatch'].every(
    (key) => config.interface?.schedules?.[key] === true,
  )) {
    throw new ConfigError('Enable the required native schedules settings before enabling per-agent delivery.');
  }
  if (current === undefined) doc.setIn(['mcpServers', 'agent-scheduler'], entry);
  if (previous !== null && !isDeepStrictEqual(yaml.parse(previous), doc.toJS())) {
    throw new ConfigError('The active legacy YAML and main YAML differ. Reconcile their settings before upgrading.');
  }
  if (current === undefined) process.stdout.write(doc.toString({ lineWidth: 0 }));
} catch (error) {
  // Parser errors can include source text and credentials. Only print our own diagnostics.
  const message = error instanceof ConfigError ? error.message : 'Invalid Orbit YAML configuration.';
  process.stderr.write(message + '\n');
  process.exitCode = 1;
}
