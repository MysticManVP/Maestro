const { spawn } = require("node:child_process");
const { createInterface } = require("node:readline");
const { bins, exec, detect } = require("./providers");
const os = require("node:os"),
  fs = require("node:fs"),
  path = require("node:path");
function percent(value, reset) {
  if (
    value == null ||
    value === "" ||
    !Number.isFinite(+value) ||
    +value < 0 ||
    +value > 100
  )
    return null;
  return { used: +value, reset: reset || "" };
}
function codexWindows(r) {
  const out = {};
  for (const w of [r?.primary, r?.secondary]) {
    const key = { 300: "five", 10080: "week" }[w?.windowDurationMins];
    if (key)
      out[key] = percent(
        w.usedPercent,
        w.resetsAt ? new Date(w.resetsAt * 1000).toLocaleString() : "",
      );
  }
  return out;
}
function claudeWindows(raw) {
  const out = {};
  for (const line of raw.split("\n")) {
    const match = line.match(
      /^\s*Current (session|week \(all models\)):\s*(\d+(?:\.\d+)?)%\s*used/i,
    );
    if (match)
      out[match[1].toLowerCase() === "session" ? "five" : "week"] = percent(
        match[2],
        line.split(/resets\s+/i)[1],
      );
  }
  return out;
}
function agyWindows(raw) {
  const out = {};
  for (const line of raw.split("\n")) {
    const m = line.match(
      /(Five Hour|Weekly) Limit Remaining\s+(\d+(?:\.\d+)?)%\s*(.*)/i,
    );
    if (!m) continue;
    const key = m[1].toLowerCase() === "weekly" ? "week" : "five";
    const value = percent(
      100 - Number(m[2]),
      Date.parse(m[3]) ? new Date(m[3]).toLocaleString() : m[3],
    );
    if (value && (!out[key] || value.used > out[key].used)) out[key] = value;
  }
  return out;
}
function codex(cwd, env) {
  if (!bins.Codex) return {};
  return new Promise((resolve) => {
    const child = spawn(bins.Codex, ["app-server"], {
      cwd,
      env,
      windowsHide: true,
      stdio: ["pipe", "pipe", "ignore"],
    });
    const timer = setTimeout(() => {
      child.kill();
      resolve({});
    }, 16000);
    child.on("error", () => {
      clearTimeout(timer);
      resolve({});
    });
    child.on("close", () => {
      clearTimeout(timer);
      resolve({});
    });
    child.stdin.on("error", () => {});
    const send = (o) => child.stdin.write(JSON.stringify(o) + "\n");
    const input = createInterface({ input: child.stdout });
    input.on("line", (s) => {
      try {
        let o = JSON.parse(s);
        if (o.id === 1) {
          send({ method: "initialized" });
          send({ id: 2, method: "account/rateLimits/read", params: {} });
        }
        if (o.id === 2) {
          child.stdin.end();
          resolve(codexWindows(o.result?.rateLimits));
        }
      } catch {}
    });
    send({
      id: 1,
      method: "initialize",
      params: { clientInfo: { name: "maestro", version: "0.1.2" } },
    });
  });
}
async function readQuotas() {
  detect();
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-quota-"));
  const env = { ...process.env };
  for (const k of [
    "ANTHROPIC_API_KEY",
    "ANTHROPIC_AUTH_TOKEN",
    "OPENAI_API_KEY",
    "CODEX_API_KEY",
    "GEMINI_API_KEY",
    "GOOGLE_API_KEY",
    "GH_TOKEN",
    "GITHUB_TOKEN",
  ])
    delete env[k];
  const query = (id, args, input = "") =>
    exec(
      bins[id],
      args,
      cwd,
      AbortSignal.timeout(20000),
      input,
      () => {},
      env,
    ).catch(() => "");
  try {
    const [Codex, raw, agy] = await Promise.all([
      codex(cwd, env),
      query(
        "Claude",
        [
          "-p",
          "--tools",
          "",
          "--strict-mcp-config",
          "--no-session-persistence",
          "--output-format",
          "stream-json",
          "--verbose",
        ],
        "/usage",
      ),
      query("Antigravity", ["usage"]),
    ]);
    let Claude = {};
    for (const l of raw.split("\n")) {
      try {
        let e = JSON.parse(l);
        if (e.type === "result" && typeof e.result === "string")
          Claude = claudeWindows(e.result);
      } catch {}
    }
    return { Codex, Claude, Antigravity: agyWindows(agy) };
  } finally {
    try {
      fs.rmdirSync(cwd);
    } catch {}
  }
}
function rolling(events, now = Date.now()) {
  const counts = {};
  for (let { provider, tokens, time } of events) {
    if (time > now || now - time >= 604800000) continue;
    const p = (counts[provider] ??= { five: 0, week: 0 });
    p.week += tokens;
    if (now - time < 18000000) p.five += tokens;
  }
  return counts;
}
module.exports = {
  readQuotas,
  rolling,
  claudeWindows,
  agyWindows,
  codexWindows,
};
