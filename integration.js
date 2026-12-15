// Opt-in live test. Sends only a synthetic fixture and uses configured CLI accounts.
const { Run } = require("./engine");
const fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path");
const root = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-fixture-"));
fs.writeFileSync(path.join(root, "answer.txt"), "41");
fs.writeFileSync(
  path.join(root, "answer.test.js"),
  "require('node:assert').strictEqual(require('node:fs').readFileSync('answer.txt','utf8').trim(),'42')",
);
let team = ["Manager", "Planner", "Reviewer", "Worker"].map((role, i) => ({
  id: String(i),
  role,
  provider: ["Codex", "Claude", "Codex", "Antigravity"][i],
  effort: "medium",
}));
let run = new Run({
  team,
  root,
  memory: [],
  goal: "Change answer.txt from 41 to 42. Do not change anything else. Assign a single task to worker 3. No worktree required.",
  settings: {
    mode: "Ask for approval",
    test: "node --test",
    minutes: 4,
    retries: 1,
    extra: 0,
  },
  snapshot(changes) {
    const [change] = changes;
    if (
      changes.length !== 1 ||
      change.name !== "answer.txt" ||
      change.before !== "41" ||
      change.after.trim() !== "42"
    ) {
      throw Error("Refusing a change outside the synthetic fixture");
    }
  },
  send(e) {
    if (e.type === "question") {
      const allow =
        e.text.startsWith("Share selected") ||
        (e.text.startsWith("Apply") &&
          e.details.includes("answer.txt") &&
          !e.details.includes(".js")) ||
        e.text.startsWith("Run project");
      if (!allow) console.log(e.text, e.details.slice(-450));
      queueMicrotask(() =>
        run.answer({ id: e.qid, value: allow ? "Approve" : "Stop" }),
      );
    }
    if (["message", "status", "diff"].includes(e.type))
      console.log(e.id, e.type, e.text.slice(0, 350));
  },
});
run
  .execute()
  .then((x) => {
    console.log(x);
    require("node:assert").equal(x, "Reviewed and tested");
  })
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
