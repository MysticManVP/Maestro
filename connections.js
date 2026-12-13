const { bins, detect, exec } = require("./providers");
const { codex } = require("./quotas");
const os = require("node:os"),
  path = require("node:path"),
  fs = require("node:fs");
const defaultLM = "http://127.0.0.1:1234/v1";
function lmAddress(value) {
  let s = String(value || "").trim();
  if (!s) throw Error("Enter your LM Studio server address.");
  if (!s.includes("://")) s = "http://" + s;
  let url;
  try {
    url = new URL(s);
  } catch {
    throw Error("Enter a valid server URL.");
  }
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    throw Error(
      "Use HTTP or HTTPS without credentials, query parameters or fragments.",
    );
  const base = url.pathname
    .replace(/\/+$/, "")
    .replace(/\/v1(?:\/(?:models|chat\/completions))?$/i, "");
  return url.origin + base + "/v1";
}
function unique(items) {
  return Array.from(
    new Map(
      items
        .filter(
          (m) => typeof m.id === "string" && m.id.length && m.id.length < 500,
        )
        .map((m) => [
          m.id,
          { id: m.id, label: (typeof m.label === "string" && m.label) || m.id },
        ]),
    ).values(),
  );
}
async function listModels(name, base, key, fetcher = fetch) {
  const api = name.endsWith(" API");
  if (api && !key) return { status: "Key required", models: [] };
  const endpoint = {
    "LM Studio": lmAddress(base) + "/models",
    Ollama: "http://127.0.0.1:11434/v1/models",
    "OpenAI API": "https://api.openai.com/v1/models",
    "Anthropic API": "https://api.anthropic.com/v1/models?limit=100",
    "Gemini API":
      "https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000",
  }[name];
  if (!endpoint) throw Error("Unknown service");
  const headers = {};
  if (name === "Anthropic API")
    Object.assign(headers, {
      "x-api-key": key,
      "anthropic-version": "2023-06-01",
    });
  if (name === "Gemini API") headers["x-goog-api-key"] = key;
  if (name === "OpenAI API") headers.Authorization = "Bearer " + key;
  const url = new URL(endpoint),
    seen = new Set(),
    models = [];
  const signal = AbortSignal.timeout(api ? 15000 : 5000);
  while (!seen.has(url.href)) {
    seen.add(url.href);
    const r = await fetcher(url, { headers, signal, redirect: "error" });
    if (!r.ok) throw Error("HTTP " + r.status);
    const data = await r.json();
    if (name === "Gemini API") {
      for (const m of data.models || [])
        if (
          !m.supportedGenerationMethods ||
          m.supportedGenerationMethods.includes("generateContent")
        )
          models.push({
            id: m.name?.replace(/^models\//, ""),
            label: m.displayName,
          });
      if (data.nextPageToken) {
        url.searchParams.set("pageToken", data.nextPageToken);
        continue;
      }
    } else {
      if (!Array.isArray(data.data))
        throw Error("Expected an OpenAI-compatible model list.");
      for (const m of data.data)
        models.push({ id: m.id, label: m.display_name || m.id });
      if (name === "Anthropic API" && data.has_more && data.last_id) {
        url.searchParams.set("after_id", data.last_id);
        continue;
      }
    }
    break;
  }
  return { status: "Connected", models: unique(models) };
}
function signed(value) {
  return value === true
    ? "Signed in"
    : value === false
      ? "Signed out"
      : "Unverified";
}
async function connections(base, getKey) {
  detect();
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-tools-"));
  const env = { ...process.env };
  for (const k of [
    "ANTHROPIC_API_KEY",
    "ANTHROPIC_AUTH_TOKEN",
    "OPENAI_API_KEY",
    "CODEX_API_KEY",
    "GOOGLE_API_KEY",
    "GEMINI_API_KEY",
    "GH_TOKEN",
    "GITHUB_TOKEN",
  ])
    delete env[k];
  const query = (name, args, input = "") =>
    exec(
      bins[name],
      args,
      cwd,
      AbortSignal.timeout(14000),
      input,
      () => {},
      name === "GitHub" ? process.env : env,
    ).catch((e) =>
      /not logged in|not signed in|please log in|please run .*login|not authenticated|loggedIn":\s*false/i.test(
        e.message,
      )
        ? "SIGNED_OUT"
        : "",
    );
  const services = {};
  try {
    await Promise.all([
      (async () => {
        let r = await codex(cwd, env, true);
        services.Codex = {
          status: signed(r.account),
          models: unique(r.models || []),
        };
      })(),
      (async () => {
        const [auth, init] = await Promise.all([
          query("Claude", ["auth", "status"]),
          query(
            "Claude",
            [
              "-p",
              "--input-format",
              "stream-json",
              "--output-format",
              "stream-json",
              "--verbose",
              "--no-session-persistence",
              "--tools",
              "",
              "--strict-mcp-config",
            ],
            JSON.stringify({
              type: "control_request",
              request_id: "models",
              request: { subtype: "initialize" },
            }) + "\n",
          ),
        ]);
        let user = auth === "SIGNED_OUT" ? false : undefined,
          models = [];
        try {
          user = JSON.parse(auth).loggedIn;
        } catch {}
        for (const l of init.split("\n")) {
          try {
            const items = JSON.parse(l).response?.response?.models;
            if (items)
              models = items
                .filter((m) => m.value !== "default")
                .map((m) => ({ id: m.value, label: m.displayName }));
          } catch {}
        }
        services.Claude = { status: signed(user), models: unique(models) };
      })(),
      (async () => {
        const result = await query("Antigravity", ["models"]);
        const models = unique(
          result
            .split("\n")
            .filter((s) => s.includes("\t"))
            .map((l) => {
              const [id, label] = l.trim().split("\t");
              return { id, label };
            }),
        );
        services.Antigravity = {
          status: signed(result === "SIGNED_OUT" ? false : undefined),
          models,
        };
      })(),
      (async () => {
        const gh = await query("GitHub", [
          "auth",
          "status",
          "--hostname",
          "github.com",
          "--json",
          "hosts",
          "--jq",
          '.hosts."github.com"[] | select(.active) | .state',
        ]);
        services.GitHub = {
          status: signed(
            gh.trim() === "success"
              ? true
              : gh === "SIGNED_OUT" || gh.trim() === "error"
                ? false
                : undefined,
          ),
        };
      })(),
      ...[
        "Ollama",
        "LM Studio",
        "OpenAI API",
        "Anthropic API",
        "Gemini API",
      ].map(async (name) => {
        try {
          services[name] = await listModels(
            name,
            base,
            name.endsWith(" API") ? getKey(name) : "",
          );
        } catch (e) {
          services[name] = {
            status: e.message.startsWith("HTTP") ? e.message : "Unreachable",
            models: [],
          };
        }
      }),
    ]);
    services.Git = { status: "Installed" };
    for (let name of ["Git", "GitHub", "Codex", "Claude", "Antigravity"])
      if (!bins[name]) services[name] = { status: "Not installed", models: [] };
    return services;
  } finally {
    try {
      fs.rmdirSync(cwd);
    } catch {}
  }
}
module.exports = { connections, defaultLM, lmAddress, listModels };
