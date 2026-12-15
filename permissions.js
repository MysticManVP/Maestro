const modes = ["Ask for approval", "Approve for me", "Full access"];
function migrate(config) {
  const { settings, team } = config;
  if (settings.mode === "Planning") settings.planOnly = true;
  if (!modes.includes(settings.mode))
    settings.mode = settings.mode === "Manual" ? modes[0] : modes[1];
  for (const a of team) {
    if (a.mode === "Planning") a.planOnly = true;
    if (!modes.includes(a.mode)) a.mode = a.mode === "Manual" ? modes[0] : "";
  }
  config.presets?.forEach(migrate);
  return config;
}
function effective(settings, agent) {
  const global = modes.includes(settings.mode) ? settings.mode : modes[1];
  return modes.includes(agent.mode) &&
    modes.indexOf(agent.mode) < modes.indexOf(global)
    ? agent.mode
    : global;
}
module.exports = { modes, migrate, effective };
