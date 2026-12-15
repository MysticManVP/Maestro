const { toolEnv } = require("./privacy");
const { spawn, spawnSync } = require("node:child_process"),
  fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os");
const home = os.homedir(),
  local = process.env.LOCALAPPDATA || home;
const lookup = {
  Codex: ["codex", local + "/Programs/OpenAI/Codex/bin"],
  Claude: ["claude", home + "/.local/bin"],
  Antigravity: ["agy", local + "/agy/bin"],
  Git: ["git", "C:/Program Files/Git/cmd"],
  GitHub: ["gh", "C:/Program Files/GitHub CLI"],
  Node: ["node", "C:/Program Files/nodejs"],
  Python: ["python"],
  Dotnet: ["dotnet", "C:/Program Files/dotnet"],
};
const bins = {};
function detect() {
  for (const [id, [name, dir]] of Object.entries(lookup)) {
    bins[id] =
      [dir, ...(process.env.PATH || "").split(";")]
        .filter((d) => d && path.isAbsolute(d))
        .map((d) => path.join(d, name + ".exe"))
        .find((f) => fs.existsSync(f)) || null;
  }
  return { ...bins };
}
detect();
function exec(
  file,
  args,
  cwd,
  signal,
  input = "",
  report = () => {},
  env = file === bins.GitHub ? toolEnv("github") : toolEnv("tool"),
) {
  return new Promise((resolve, reject) => {
    if (!file) return reject(Error("Tool missing. Check Connections."));
    signal?.throwIfAborted();
    if (file === bins.Git)
      args = [
        "-c",
        "core.fsmonitor=false",
        "-c",
        "core.hooksPath=NUL",
        ...args,
      ];
    const child = spawn(file, args, {
      cwd,
      windowsHide: true,
      env,
      stdio: "pipe",
    });
    let out = "",
      err = "",
      over = false;
    const kill = () => {
      if (child.pid && child.exitCode === null) {
        if (process.platform === "win32")
          spawnSync(
            path.join(process.env.SystemRoot, "System32/taskkill.exe"),
            ["/pid", String(child.pid), "/t", "/f"],
            { windowsHide: true },
          );
        else child.kill();
      }
    };
    signal?.addEventListener("abort", kill, { once: true });
    child.on("error", reject);
    for (const s of ["stdout", "stderr"])
      child[s].setEncoding("utf8").on("data", (d) => {
        if (over) return;
        if (s === "stdout") out += d;
        else err += d;
        if (out.length + err.length > 8e6) {
          over = true;
          kill();
        }
        report(d, s);
      });
    child.on("close", (code) => {
      signal?.removeEventListener("abort", kill);
      if (signal?.aborted) return reject(Error("Interrupted"));
      if (over) return reject(Error("Output limit exceeded"));
      if (code !== 0)
        return reject(
          Error(
            (err + "\n" + out).trim().slice(-1300) || "Process exited " + code,
          ),
        );
      resolve(out);
    });
    child.stdin.on("error", () => {});
    child.stdin.end(input);
  });
}
function parseResponse(raw, p) {
  let body = "",
    tokens = 0,
    cost = 0;
  for (const line of raw.trim().split("\n")) {
    let e;
    try {
      e = JSON.parse(line);
    } catch {
      continue;
    }
    if (e.event === "result") {
      if (e.result.status !== "SUCCESS") throw Error(e.result.error);
      body = e.result.response;
      tokens = e.result.usage?.total_tokens || 0;
      continue;
    }
    if (e.is_error || e.type === "error")
      throw Error(e.result || e.message || "Provider error");
    if (e.item?.type === "agent_message") body = e.item.text;
    if (e.type === "result" || e.result) body = e.result || e.response || body;
    if (e.message?.role === "assistant")
      body = e.message.content?.map?.((x) => x.text || "").join("") || body;
    if (e.usage)
      tokens +=
        Number(e.usage.input_tokens || 0) +
        Number(e.usage.output_tokens || 0) +
        Number(e.usage.cache_read_input_tokens || 0) +
        Number(e.usage.cache_creation_input_tokens || 0);
    if (e.total_cost_usd) cost = e.total_cost_usd;
  }
  if (!body && p === "Antigravity") {
    let e = JSON.parse(raw);
    body = e.response || e.result || e.text || raw;
    tokens = e.stats?.total_tokens || tokens;
  }
  return { body, tokens, cost };
}
function jsonBody(body) {
  if (typeof body === "object" && body) return body;
  const obj = JSON.parse(
    body.slice(body.indexOf("{"), body.lastIndexOf("}") + 1),
  );
  if (typeof obj.summary !== "string") throw Error("Response needs a summary");
  return obj;
}
async function invoke(
  a,
  prompt,
  signal,
  log,
  getKey,
  lmBase = "http://127.0.0.1:1234/v1",
  partial = () => {},
) {
  let p = a.provider,
    m = a.model?.trim(),
    eff = a.effort;
  if (
    [
      "Ollama",
      "LM Studio",
      "OpenAI API",
      "Anthropic API",
      "Gemini API",
    ].includes(p)
  ) {
    if (!m) throw Error("Select a model in the agent inspector");
    let key = p.endsWith("API") ? getKey(p) : "";
    if (p.endsWith("API") && !key)
      throw Error("Add your API key in Connections");
    let url = {
      Ollama: "http://127.0.0.1:11434/v1/chat/completions",
      "LM Studio": lmBase + "/chat/completions",
      "OpenAI API": "https://api.openai.com/v1/chat/completions",
      "Gemini API":
        "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
      "Anthropic API": "https://api.anthropic.com/v1/messages",
    }[p];
    let body = { model: m, messages: [{ role: "user", content: prompt }] },
      headers = { "Content-Type": "application/json" };
    if (p === "Anthropic API") {
      headers["x-api-key"] = key;
      headers["anthropic-version"] = "2023-06-01";
      body.max_tokens = 8192;
    } else if (key) headers.Authorization = "Bearer " + key;
    if (p === "OpenAI API" && eff) body.reasoning_effort = eff;
    const response = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal,
      redirect: "error",
    });
    if (!response.ok)
      throw Error(p + " HTTP " + response.status + " " + response.statusText);
    const r = await response.json(),
      u = r.usage || {};
    return {
      body:
        r.choices?.[0]?.message?.content ||
        r.content?.find((x) => x.type === "text")?.text,
      tokens: u.total_tokens || (u.input_tokens || 0) + (u.output_tokens || 0),
      cost: 0,
    };
  }
  if (!["Claude", "Codex", "Antigravity"].includes(p))
    throw Error("Unknown provider");
  if (m && (m.startsWith("-") || m.length > 500 || /[\x00-\x1f]/.test(m)))
    throw Error("Invalid model identifier");
  let args = m ? ["--model", m] : [];
  if (p === "Codex")
    args = [
      "exec",
      "--skip-git-repo-check",
      "--ephemeral",
      "--ignore-user-config",
      "--sandbox",
      "read-only",
      "--json",
      ...args,
      ...(eff ? ["-c", 'model_reasoning_effort="' + eff + '"'] : []),
      "-",
    ];
  else {
    if (eff) args.push("--effort", eff);
    args =
      p === "Claude"
        ? [
            "-p",
            "--include-partial-messages",
            "--no-session-persistence",
            "--tools",
            "",
            "--strict-mcp-config",
            "--disable-slash-commands",
            "--output-format",
            "stream-json",
            "--verbose",
            ...args,
          ]
        : [
            "--mode",
            "plan",
            "--sandbox",
            "--input-format",
            "stream-json",
            "--output-format",
            "stream-json",
            ...args,
            "--print=",
          ];
  }
  const env = toolEnv("agent");
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-"));
  try {
    let pending = "",
      streamed = "",
      last = "";
    const output = await exec(
      bins[p],
      args,
      cwd,
      signal,
      p === "Antigravity"
        ? JSON.stringify({
            event: "user",
            message: { role: "user", content: prompt, text: prompt },
          }) + "\n"
        : prompt,
      (d, s) => {
        if (s === "stderr") log(d);
        else {
          const lines = (pending + d).split("\n");
          pending = lines.pop();
          for (let l of lines) {
            try {
              let e = JSON.parse(l);
              if (e.type === "stream_event") {
                const delta = e.event?.delta;
                if (
                  delta?.type === "text_delta" &&
                  typeof delta.text === "string" &&
                  streamed.length < 50000
                ) {
                  streamed += delta.text;
                  const summary = summaryPrefix(streamed);
                  if (summary && summary !== last) {
                    partial(summary);
                    last = summary;
                  }
                }
                continue;
              }
              if (e.type) log(e.type + " " + (e.item?.type || ""));
            } catch {}
          }
        }
      },
      env,
    );
    return parseResponse(output, p);
  } finally {
    try {
      fs.rmdirSync(cwd);
    } catch {}
  }
}
// Only display a leading summary string. Keep edits and private provider events out of chat.
function summaryPrefix(source) {
  const prefix = source.match(/^\s*\{\s*"summary"\s*:\s*"/);
  if (!prefix) return "";
  let rest = source.slice(prefix[0].length);
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === "\\") i++;
    else if (rest[i] === '"') {
      rest = rest.slice(0, i);
      break;
    }
  }
  try {
    return JSON.parse('"' + rest + '"');
  } catch {
    return "";
  }
}
module.exports = {
  summaryPrefix,
  invoke,
  bins,
  exec,
  detect,
  jsonBody,
  parseResponse,
};
