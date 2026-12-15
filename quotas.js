const { toolEnv } = require("./privacy");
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
        w.resetsAt ? new Date(w.resetsAt * 1000).toISOString() : "",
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
      Date.parse(m[3]) ? new Date(m[3]).toISOString() : m[3],
    );
    if (value && (!out[key] || value.used > out[key].used)) out[key] = value;
  }
  return out;
}
function codex(cwd, env, catalog = false) {
  if (!bins.Codex) return {};
  return new Promise((resolve) => {
    const child = spawn(bins.Codex, ["app-server"], {
      cwd,
      env,
      windowsHide: true,
      stdio: ["pipe", "pipe", "ignore"],
    });
    const models = [];
    let account,
      finished = false;
    const finish = () => {
      if (account !== undefined && finished) {
        child.stdin.end();
        resolve({ account, models });
      }
    };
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
          if (catalog) {
            send({
              id: 3,
              method: "account/read",
              params: { refreshToken: false },
            });
            send({ id: 4, method: "model/list", params: {} });
          } else send({ id: 2, method: "account/rateLimits/read", params: {} });
        }
        if (o.id === 3) {
          account = o.result ? !!o.result.account : null;
          finish();
        }
        if (o.id === 4) {
          for (let m of o.result?.data || [])
            models.push({ id: m.model, label: m.displayName });
          if (o.result?.nextCursor)
            send({
              id: 4,
              method: "model/list",
              params: { cursor: o.result.nextCursor },
            });
          else {
            finished = true;
            finish();
          }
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
      params: { clientInfo: { name: "maestro", version: "0.1.8" } },
    });
  });
}
async function readQuotas(publish = () => {}) {
  detect();
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-quota-"));
  const env = toolEnv("agent");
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
    const result = {};
    async function report(provider, request) {
      const windows = await request;
      result[provider] = windows;
      publish(provider, windows);
    }
    async function readClaude() {
      const raw = await query(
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
      );
      let Claude = {};
      for (const l of raw.split("\n")) {
        try {
          let e = JSON.parse(l);
          if (e.type === "result" && typeof e.result === "string")
            Claude = claudeWindows(e.result);
        } catch {}
      }

      return Claude;
    }
    await Promise.all([
      report("Codex", codex(cwd, env)),
      report("Claude", readClaude()),
      report("Antigravity", query("Antigravity", ["usage"]).then(agyWindows)),
    ]);
    return result;
  } finally {
    try {
      fs.rmdirSync(cwd);
    } catch {}
  }
}
function rolling(events, now = Date.now(), details = false) {
  const counts = {};
  for (let { provider, tokens, time } of events) {
    if (time > now || now - time >= 604800000) continue;
    const p = (counts[provider] ??= { five: 0, week: 0 });
    if (details) {
      const next = Math.min(
        time + 604800000,
        now - time < 18000000 ? time + 18000000 : Infinity,
      );
      p.next = Math.min(p.next || Infinity, next);
    }
    p.week += tokens;
    if (now - time < 18000000) p.five += tokens;
  }
  return counts;
}
module.exports = {
  codex,
  readQuotas,
  rolling,
  claudeWindows,
  agyWindows,
  codexWindows,
};
