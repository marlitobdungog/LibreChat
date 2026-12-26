const { createMainThreadHandler } = require('@librechat/api');
const db = require('~/models');

module.exports = createMainThreadHandler({
  getConvo: db.getConvo,
  saveConvo: db.saveConvo,
  deleteConvos: db.deleteConvos,
  getAgentMainThread: db.getAgentMainThread,
  claimAgentMainThread: db.claimAgentMainThread,
});
