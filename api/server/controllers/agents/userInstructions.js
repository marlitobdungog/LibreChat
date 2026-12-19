const { createAgentUserInstructionHandlers } = require('@librechat/api');
const db = require('~/models');

module.exports = createAgentUserInstructionHandlers({
  listAgentUserInstructions: db.listAgentUserInstructions,
  createAgentUserInstruction: db.createAgentUserInstruction,
  markAgentUserInstructionRemoved: db.markAgentUserInstructionRemoved,
});
