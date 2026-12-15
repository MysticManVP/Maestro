// Keep the saved event log intact. Only the conversation belongs in follow-up prompts.
function transcript(events) {
  const rows = [];
  let work = [];
  function flush(done) {
    // 0.1.6 stored reports and replies under the same type.
    if (
      done &&
      !done.error &&
      ["Reply received", "Plan ready", "Reviewed and tested"].includes(
        done.text,
      )
    ) {
      const last = work.findLast((m) => m.type === "message");
      if (last && last.reply === undefined) {
        work = work.filter((m) => m !== last);
        flush();
        rows.push({ ...last, reply: true });
        return;
      }
    }
    if (work.length)
      rows.push({ type: "work", items: work, elapsed: done?.elapsed });
    work = [];
  }
  for (const m of events) {
    if (m.type === "done") {
      flush(m);
      if (m.error)
        rows.push(
          m.text?.startsWith("No file changes proposed")
            ? {
                ...m,
                text: "No files changed. Open the work details to see the findings from this earlier run.",
              }
            : m,
        );
    } else if (m.from || m.type === "local" || m.reply === true) {
      flush();
      rows.push(m);
    } else work.push(m);
  }
  flush();
  return rows;
}
module.exports = { transcript };
