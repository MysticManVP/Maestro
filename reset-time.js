function resetTime(raw, now) {
  if (!raw) return NaN;
  if (/^\d{4}-/.test(raw)) return Date.parse(raw);
  const m = raw
    .trim()
    .match(
      /^(?:([a-z]{3,9})\s+(\d{1,2}),?\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)(?:\s+\(([^)]+)\))?$/i,
    );
  if (!m) return Date.parse(raw);
  const date = new Date(now);
  const hour = (Number(m[3]) % 12) + (m[5].toLowerCase() === "pm" ? 12 : 0);
  const month = m[1] ? new Date(m[1] + " 1 2000").getMonth() : date.getMonth();
  const d = new Date(
    date.getFullYear(),
    month,
    +m[2] || date.getDate(),
    hour,
    +m[4] || 0,
  );
  if (m[1] && d.getTime() < now - 180 * 86400000)
    d.setFullYear(d.getFullYear() + 1);
  if (!m[1] && d.getTime() < now - 60000) d.setDate(d.getDate() + 1);
  return +d;
}
function nextReset(windows, total, local, now = Date.now()) {
  const items = ["five", "week"].map((k) => ({
    key: k,
    raw: windows?.[k]?.reset,
    time: resetTime(windows?.[k]?.reset, now),
  }));
  const first = items
    .filter((x) => x.time > now)
    .sort((a, b) => a.time - b.time)[0];
  const time = local ? total?.next : first?.time;
  if (!time || time <= now)
    return {
      label: local
        ? "Rolling"
        : items.find((x) => x.raw && !Number.isFinite(x.time))?.raw ||
          "Reset —",
      title: local
        ? "Rolling usage, no fixed reset"
        : "No upcoming reset reported",
    };
  const d = new Date(time),
    today = d.toDateString() === new Date(now).toDateString();
  const when = d.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
  const day = today
    ? ""
    : d.toLocaleDateString(undefined, { weekday: "short" }) + " ";
  return {
    label: (local ? "Next " : "Resets ") + day + when,
    title:
      (local
        ? "Next tokens expire"
        : first.key === "five"
          ? "5-hour reset"
          : "Weekly reset") +
      " · " +
      d.toLocaleString(),
  };
}
module.exports = { resetTime, nextReset };
