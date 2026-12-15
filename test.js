const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os");
const w = require("./workspace"),
  { Run } = require("./engine"),
  { parseResponse } = require("./providers");
function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "maestro-test-"));
  fs.writeFileSync(path.join(root, "value.txt"), "0");
  return root;
}
function harness(options = {}) {
  const root = fixture(),
    events = [],
    backups = [];
  const team = ["Manager", "Planner", "Reviewer", "Worker", "Second"].map(
    (role, i) => ({ role, id: String(i), provider: "fake" + i }),
  );
  let r = new Run({
    root,
    team,
    memory: [],
    goal: "Fix value",
    settings: { mode: "Full access", minutes: 1, retries: 1, extra: 1 },
    snapshot: (c) => backups.push(c),
    send: (e) => events.push(e),
    call: async (a) => ({
      body: {
        summary: "ok",
        tasks: [{ worker: "3", title: "Fix", files: ["value.txt"] }],
        edits: [{ path: "value.txt", content: "1" }],
        approved: true,
      },
    }),
    ...options,
  });
  r.check = async () => ({ passed: true });
  return { r, events, backups, root };
}
test("reject traversal, links, credentials, Windows device paths and ADS", () => {
  const root = fixture();
  for (let p of [
    "../x",
    "x/.git/config",
    "a\\x",
    "aux.txt",
    "C:/x",
    "x:stream",
    "x.",
    "secrets.txt",
    ".env",
    "a/../b",
  ])
    assert.throws(() => w.locate(root, p));
  fs.linkSync(path.join(root, "value.txt"), path.join(root, "other.txt"));
  assert.throws(() => w.read(root, "other.txt"));
});
test("external changes prevent the whole write batch", () => {
  const root = fixture(),
    edits = w.proposal(root, { "value.txt": "0" }, [
      { path: "new", content: "x" },
      { path: "value.txt", content: "1" },
    ]);
  fs.writeFileSync(path.join(root, "value.txt"), "user");
  assert.throws(() => w.apply(root, edits));
  assert.equal(w.read(root, "new"), null);
  assert.equal(w.read(root, "value.txt"), "user");
});
test("review rejection causes a revision with prior feedback and checkpoints", async () => {
  const { r, root, backups } = harness();
  let n = 0,
    prior = r.call;
  r.call = async (a, p) => {
    let v = await prior(a);
    if (a.id === "2") {
      v.body.approved = ++n === 2;
      v.body.summary = "revise value";
    }
    if (a.id === "3" && n) {
      assert.match(p, /revise value/);
      v.body.edits[0].content = "2";
    }
    return v;
  };
  assert.equal(await r.execute(), "Reviewed and tested");
  assert.equal(w.read(root, "value.txt"), "2");
  assert.equal(backups[1][0].before, "1");
});
test("manual approvals block access until user answers", async () => {
  const { r, events, root } = harness();
  r.settings.mode = "Ask for approval";
  r.send = (e) => {
    if (e.type === "question")
      queueMicrotask(() => r.answer({ id: e.qid, value: "Stop" }));
  };
  await assert.rejects(r.execute(), /Stopped/);
  assert.equal(w.read(root, "value.txt"), "0");
});
test("planning never invokes workers or writes files", async () => {
  const { r, backups } = harness();
  r.settings.planOnly = true;
  assert.equal(await r.execute(), "Plan ready");
  assert.equal(backups.length, 0);
});
test("failed tests override reviewer approval", async () => {
  const { r } = harness();
  r.check = async () => ({ passed: false, output: "failure" });
  await assert.rejects(r.execute(), /Revision limit/);
});
test("quota error waits for user-selected provider", async () => {
  const { r } = harness();
  let old = r.call,
    asked = false;
  r.call = async (a) => {
    if (a.provider === "fake1") throw Error("429");
    return old(a);
  };
  r.send = (e) => {
    if (e.type === "question") {
      assert.match(e.details, /429/);
      asked = true;
      queueMicrotask(() => r.answer({ id: e.qid, value: e.choices[1] }));
    }
  };
  await r.execute();
  assert.ok(asked);
  assert.equal(r.team[1].provider, "fake0");
});
test("overlapping workers produce one manager resolution", async () => {
  const { r, root } = harness();
  let old = r.call;
  r.call = async (a, p) => {
    let res = await old(a);
    res.body.tasks.push({ worker: "4", title: "second" });
    if (a.id === "4") res.body.edits[0].content = "3";
    if (p.includes("Merge both"))
      Object.assign(res.body, { content: "4", uncertain: false });
    return res;
  };
  await r.execute();
  assert.equal(w.read(root, "value.txt"), "4");
});
test("stop aborts in-flight work", async () => {
  const { r } = harness({
    call: async (a, p, signal) =>
      new Promise((_, reject) => {
        signal.onabort = () => reject(Error("stopped"));
        queueMicrotask(() => r.stop());
      }),
  });
  await assert.rejects(r.execute());
});
test("antigravity structured usage", () => {
  let v = parseResponse(
    JSON.stringify({
      event: "result",
      result: {
        response: "ok",
        status: "SUCCESS",
        usage: { total_tokens: 50 },
      },
    }),
    "Antigravity",
  );
  assert.equal(v.tokens, 50);
  assert.equal(v.body, "ok");
});

const {
  rolling,
  claudeWindows,
  codexWindows,
  agyWindows,
} = require("./quotas");
test("five-hour and weekly usage handle reversed slots, remaining and missing data", () => {
  assert.deepEqual(
    codexWindows({
      primary: { windowDurationMins: 10080, usedPercent: 17 },
      secondary: { windowDurationMins: 300, usedPercent: 0 },
    }),
    { five: { used: 0, reset: "" }, week: { used: 17, reset: "" } },
  );
  const agy = agyWindows(
    "Gemini Models Weekly Limit Remaining 85%\nGemini Models Five Hour Limit Remaining 100%",
  );
  assert.equal(agy.five.used, 0);
  assert.equal(agy.week.used, 15);
  assert.deepEqual(claudeWindows("Not logged in"), {});
  const claude = claudeWindows(
    "Current session: 12% used · resets tomorrow\nCurrent week (all models): 37% used\nCurrent week (Sonnet only): 50% used",
  );
  assert.equal(claude.five.reset, "tomorrow");
  assert.equal(claude.week.used, 37);
});
test("local totals expire at the two rolling window boundaries", () => {
  const now = 1e9;
  assert.deepEqual(
    rolling(
      [0, 18000000, 604800000].map((age) => ({
        provider: "Ollama",
        tokens: 12,
        time: now - age,
      })),
      now,
    ),
    { Ollama: { five: 12, week: 24 } },
  );
});

const { listModels, lmAddress, defaultLM } = require("./connections");
test("LM Studio accepts host and API URLs and rejects embedded credentials", () => {
  for (let s of [
    "127.0.0.1:1234",
    "http://127.0.0.1:1234/v1/",
    "http://127.0.0.1:1234/v1/chat/completions",
    "http://127.0.0.1:1234/v1/models",
  ])
    assert.equal(lmAddress(s), defaultLM);
  for (let s of [
    "",
    "file:///tmp/a",
    "http://name:password@example.com",
    "http://x/?key=abc",
  ])
    assert.throws(() => lmAddress(s));
});
test("LM Studio discovery and agent requests use the same custom server", async (t) => {
  let calls = [];
  const server = require("node:http").createServer((req, res) => {
    calls.push(req.url);
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify(
        req.method === "GET"
          ? { data: [{ id: "tiny" }] }
          : { choices: [{ message: { content: "hello" } }] },
      ),
    );
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const base = lmAddress(
    "http://127.0.0.1:" + server.address().port + "/custom/",
  );
  let result = await listModels("LM Studio", base);
  assert.equal(result.models[0].id, "tiny");
  let reply = await require("./providers").invoke(
    { provider: "LM Studio", model: "tiny" },
    "test",
    AbortSignal.timeout(3000),
    () => {},
    () => {},
    base,
  );
  assert.equal(reply.body, "hello");
  assert.deepEqual(calls, ["/custom/v1/models", "/custom/v1/chat/completions"]);
});
test("API model discovery follows provider pagination and deduplicates IDs", async () => {
  let i = 0;
  let r = await listModels(
    "Anthropic API",
    defaultLM,
    "test",
    async (url, options) => {
      assert.equal(url.host, "api.anthropic.com");
      if (i) assert.equal(url.searchParams.get("after_id"), "one");
      return {
        ok: true,
        json: async () =>
          i++
            ? { data: [{ id: "one" }, { id: "two" }] }
            : { data: [{ id: "one" }], has_more: true, last_id: "one" },
      };
    },
  );
  assert.deepEqual(
    r.models.map((x) => x.id),
    ["one", "two"],
  );
});

test("project tools only inherit the minimum environment", () => {
  const { toolEnv } = require("./privacy");
  const env = {
    Path: "bin",
    SystemRoot: "windows",
    Cloud_Secret: "example",
    GH_TOKEN: "example",
    NODE_OPTIONS: "example",
    CODEX_HOME: "custom",
  };
  assert.deepEqual(toolEnv("test", env), {
    Path: "bin",
    SystemRoot: "windows",
  });
  assert.equal(toolEnv("agent", env).GH_TOKEN, undefined);
  assert.equal(toolEnv("agent", env).CODEX_HOME, "custom");
  assert.equal(toolEnv("github", env).GH_TOKEN, "example");
});
test("sensitive files, changes and prompts do not cross the provider boundary", async () => {
  let calls = 0;
  const { root, r } = harness({
    call: async () => {
      calls++;
      throw Error("unexpected request");
    },
  });
  const content = JSON.stringify({ password: "synthetic-value" });
  fs.writeFileSync(path.join(root, "sample.json"), content);
  assert.deepEqual(w.context(root, ["sample.json"], "sample"), {});
  assert.throws(() => w.proposal(root, {}, [{ path: "extra.txt", content }]));
  assert.throws(() =>
    w.apply(root, [{ name: "extra.txt", before: null, after: content }]),
  );
  r.goal = "Review password=" + "synthetic-value";
  await assert.rejects(r.execute(), /credentials/);
  assert.equal(calls, 0);
});
test("test stdout stays local and does not enter reviewer evidence", async () => {
  const { root, r } = harness();
  fs.writeFileSync(
    path.join(root, "sample.test.js"),
    "console.log('local diagnostic');require('node:test')('test',()=>{})",
  );
  r.settings.test = "node --test";
  const check = await Run.prototype.check.call(r, r.team[0], root);
  assert.equal(check.passed, true);
  assert.doesNotMatch(JSON.stringify(check), /local diagnostic/);
});
test("changing provider during a supervised file approval requires a new decision", async () => {
  const { r } = harness();
  r.settings.mode = "Ask for approval";
  let approvals = [];
  r.send = (e) => {
    if (e.type !== "question") return;
    approvals.push(e.text);
    if (approvals.length === 1) r.switch({ id: e.id, provider: "replacement" });
    queueMicrotask(() =>
      r.answer({
        id: e.qid,
        value: approvals.length === 1 ? "Approve" : "Stop",
      }),
    );
  };
  await assert.rejects(r.execute(), /Stopped/);
  assert.match(approvals[1], /replacement/);
});

const { latest, download } = require("./updater");
const { createHash } = require("node:crypto");
const bytes = Buffer.from("inert test payload");
const candidate = {
  tag: "v0.1.10",
  size: bytes.length,
  digest: "sha256:" + createHash("sha256").update(bytes).digest("hex"),
};
test("public updater checks version and stable release without authentication", async () => {
  const request = async (url, opts) => {
    assert.equal(opts.credentials, "omit");
    assert.ok(!opts.headers.Authorization);
    return Response.json({
      tag_name: candidate.tag,
      assets: [
        { ...candidate, state: "uploaded", name: "Maestro-Windows-x64.exe" },
      ],
    });
  };
  assert.deepEqual(await latest("0.1.9", request), candidate);
  assert.equal(await latest("0.1.10", request), null);
  assert.equal(await latest("0.2.0", request), null);
  assert.equal(
    await latest("0.1.9", () =>
      Response.json({ tag_name: candidate.tag, prerelease: true }),
    ),
    null,
  );
  await assert.rejects(
    latest("0.1.9", () =>
      Response.json({ tag_name: candidate.tag, assets: [] }),
    ),
    /verifiable/,
  );
});
test("updater streams verified public release assets, blocks mismatches and offsite redirects", async () => {
  const progress = [];
  const fixture = (url, options) => {
    assert.equal(options.credentials, "omit");
    assert.equal(options.redirect, "manual");
    return url.host === "github.com"
      ? Response.redirect("https://release-assets.githubusercontent.com/file")
      : new Response(bytes);
  };
  const file = await download(candidate, (p) => progress.push(p), fixture);
  try {
    assert.deepEqual(fs.readFileSync(file), bytes);
    assert.equal(progress.at(-1), 100);
  } finally {
    fs.unlinkSync(file);
    fs.rmdirSync(path.dirname(file));
  }
  await assert.rejects(
    download({ ...candidate, digest: "bad" }, () => {}, fixture),
    /verification failed/,
  );
  await assert.rejects(
    download(
      candidate,
      () => {},
      () => Response.redirect("https://example.org/file"),
    ),
    /Unexpected update server/,
  );
});
test("chat without a folder replies directly and never schedules project work", async () => {
  let roles = [];
  let { r } = harness({
    root: "",
    call: async (a) => {
      roles.push(a.role);
      return { body: { summary: "answer" } };
    },
  });
  assert.equal(await r.execute(), "Reply received");
  assert.deepEqual(roles, ["Manager"]);
});
test("agent activity distinguishes workers, waits and completed checks", async () => {
  const { events, r } = harness();
  await r.execute();
  assert.ok(
    events.some(
      (e) => e.id === "3" && e.type === "status" && e.activity === "Fix",
    ),
  );
  assert.ok(
    events.some(
      (e) => e.id === "3" && e.type === "status" && e.text === "Ready",
    ),
  );
  assert.ok(
    events.some((e) => e.type === "files" && e.files[0] === "value.txt"),
  );
});

test("live text contains only the leading assistant summary", () => {
  const { summaryPrefix } = require("./providers");
  assert.equal(summaryPrefix('{"summary":"Working on it'), "Working on it");
  assert.equal(summaryPrefix('{"summary":"Done","edits":[{}]}'), "Done");
  assert.equal(summaryPrefix('{"other":"hidden"}'), "");
});

test("all five HTTP providers request streams and decode split UTF-8 events", async () => {
  const { invoke } = require("./providers"),
    original = global.fetch;
  try {
    for (const provider of [
      "Ollama",
      "LM Studio",
      "Anthropic API",
      "Gemini API",
      "OpenAI API",
    ]) {
      const parts = [
        '{"summary":"Rain 🌧',
        ' falls","edits":[{"content":"hidden"}]}',
      ];
      const anthropic = provider === "Anthropic API";
      const events = parts.map((text) =>
        anthropic
          ? { type: "content_block_delta", delta: { type: "text_delta", text } }
          : { choices: [{ delta: { content: text } }] },
      );
      events.unshift(
        anthropic
          ? { type: "message_start", message: { usage: { input_tokens: 12 } } }
          : { choices: [{ delta: { reasoning: "hidden" } }] },
      );
      events.push(
        anthropic
          ? { type: "message_delta", usage: { output_tokens: 8 } }
          : { usage: { total_tokens: 20 } },
      );
      const bytes = Buffer.from(
        events.map((e) => "data: " + JSON.stringify(e) + "\r\n\r\n").join("") +
          "data: [DONE]",
      );
      let progress = [];
      global.fetch = async (url, init) => {
        assert.equal(JSON.parse(init.body).stream, true);
        return new Response(
          new ReadableStream({
            start(c) {
              for (const b of bytes) c.enqueue(Uint8Array.of(b));
              c.close();
            },
          }),
          { headers: { "content-type": "text/event-stream" } },
        );
      };
      const r = await invoke(
        { provider, model: "fixture" },
        "test",
        undefined,
        () => {},
        () => "test",
        undefined,
        (s) => progress.push(s),
      );
      assert.deepEqual(progress, ["Rain 🌧", "Rain 🌧 falls"]);
      assert.equal(r.tokens, 20);
      assert.equal(r.body, parts.join(""));
    }
  } finally {
    global.fetch = original;
  }
});
test("provider events expose tool names and status without arguments or reasoning", () => {
  const tools = [],
    visible = [];
  const s = require("./stream").streamEvents(
    (v) => visible.push(v),
    (...args) => tools.push(args),
  );
  s.event({
    method: "item/started",
    params: { item: { id: "1", type: "commandExecution", command: "hidden" } },
  });
  s.event({
    method: "item/completed",
    params: {
      item: { id: "1", type: "commandExecution", status: "completed" },
    },
  });
  s.event({
    type: "stream_event",
    event: {
      type: "content_block_start",
      content_block: {
        id: "2",
        type: "tool_use",
        name: "Read",
        input: "hidden",
      },
    },
  });
  s.event({
    message: {
      content: [{ type: "tool_result", tool_use_id: "2", is_error: true }],
    },
  });
  s.event({
    event: "step_update",
    step_update: { step_type: "thinking", text_delta: '{"summary":"hidden"}' },
  });
  s.event({
    event: "step_update",
    step_update: { text_delta: '{"summary":"hello"}' },
  });
  assert.deepEqual(visible, ["hello"]);
  assert.deepEqual(tools, [
    ["Shell", "running", "1"],
    ["Shell", "done", "1"],
    ["Read", "running", "2"],
    ["Read", "failed", "2"],
  ]);
});
test("project tool rows track file work from start through completion", async () => {
  const { r, events } = harness();
  await r.execute();
  for (const name of ["List files", "Read", "Edit"]) {
    const rows = events.filter((e) => e.type === "tool" && e.text === name);
    assert.deepEqual(
      rows.map((r) => r.status),
      ["running", "done"],
    );
    assert.equal(rows[0].key, rows[1].key);
    if (name === "Read") assert.match(rows[1].detail, /value.txt/);
  }
});

const { transcript } = require("./transcript");
test("a completed team turn shows one verified reply", async () => {
  const { r, events } = harness();
  await r.execute();
  const rows = transcript(
    events.filter((e) =>
      ["message", "handoff", "diff", "tool", "files"].includes(e.type),
    ),
  );
  assert.deepEqual(
    rows.map((e) => e.type),
    ["work", "message"],
  );
  assert.equal(rows[1].reply, true);
  assert.ok(rows[0].items.some((e) => e.type === "diff"));
});
test("read-only workers return one synthesized answer without claiming completion", async () => {
  const { r, events, backups } = harness();
  const previous = r.call;
  r.call = async (a, p, ...rest) => {
    if (a.id === "3")
      return { body: { summary: "No online evidence", edits: [] } };
    if (p.includes("Reply with a single")) {
      assert.match(p, /No online evidence/);
      return {
        body: {
          summary: "No files changed. I could not verify online claims.",
        },
      };
    }
    return previous(a, p, ...rest);
  };
  assert.equal(await r.execute(), "No changes made");
  assert.equal(backups.length, 0);
  assert.deepEqual(
    events.filter((e) => e.reply).map((e) => e.text),
    ["No files changed. I could not verify online claims."],
  );
});
test("legacy transcripts hide team reports and success footers but preserve answers and failures", () => {
  const rows = transcript([
    { from: "You", text: "help" },
    { type: "message", text: "assignment" },
    { type: "handoff", text: "Plan sent" },
    { type: "message", text: "answer" },
    { type: "done", text: "Reviewed and tested" },
    { from: "You", text: "again" },
    { type: "message", text: "worker" },
    { type: "done", error: true, text: "Stopped" },
  ]);
  assert.deepEqual(
    rows.filter((m) => m.type !== "work").map((m) => m.text),
    ["help", "answer", "again", "Stopped"],
  );
});
test("project questions return one answer without exposing planning notes", async () => {
  const { r, events } = harness({
    call: async () => ({ body: { answerOnly: true, summary: "Yes." } }),
  });
  await r.execute();
  assert.deepEqual(
    events.filter((e) => e.reply).map((e) => e.text),
    ["Yes."],
  );
});

const research = require("./research"),
  agentTools = require("./agent-tools");
test("the web reader accepts only public HTTPS sites and public IPv4 destinations", () => {
  for (const url of [
    "file:///tmp/file",
    "http://example.org",
    "https://127.0.0.1",
    "https://[::1]/",
    "https://router.local",
    "https://site.example.org:81",
    "https://user@example.org",
    "https://localhost/",
    "https://0x7f000001",
  ])
    assert.throws(() => research.target(url));
  for (const address of [
    "127.0.0.1",
    "10.0.0.1",
    "169.254.169.254",
    "192.168.1.4",
    "100.64.0.1",
    "::1",
  ])
    assert.equal(research.publicIP(address), false);
  assert.equal(research.publicIP("8.8.8.8"), true);
  assert.equal(
    research.target("https://example.org/page#anchor").href,
    "https://example.org/page",
  );
  assert.throws(() =>
    agentTools.normalize(
      { tool: "web_search", query: "C:\\project\\source.js" },
      "",
    ),
  );
});
test("search results preserve citations and the text reader skips script content", () => {
  const results = research.searchResults(
    "<rss><channel><item><title>A &amp; B</title><link>https://example.org/page</link><description>Result</description></item><item><link>http://localhost</link></item></channel></rss>",
  );
  assert.deepEqual(results, [
    { title: "A & B", url: "https://example.org/page", snippet: "Result" },
  ]);
  assert.equal(
    research.pageText(
      "<p>Read</p><script>hidden</script><style>hidden</style><p>this</p>",
    ),
    "Read this",
  );
});
test("every role including custom agents can combine project and web tools and return only one reply", async () => {
  const { r, events } = harness();
  r.settings.web = "Allow";
  r.web = async (req) =>
    req.tool === "web_search"
      ? [{ url: "https://example.org/", title: "example" }]
      : { url: req.url, text: "public documentation" };
  for (const a of r.team) {
    let requests = 0;
    r.call = async (_, prompt) => {
      requests++;
      if (requests === 1)
        return {
          body: JSON.stringify({
            requests: [
              { tool: "list_files" },
              { tool: "search_files", query: "0" },
              { tool: "read_file", path: "value.txt" },
              { tool: "web_search", query: "example" },
            ],
          }),
          tokens: 1,
        };
      assert.match(prompt, /"content":"0"/);
      assert.match(prompt, /"matches":/);
      if (requests === 2)
        return {
          body: {
            requests: [{ tool: "open_url", url: "https://example.org/" }],
          },
          tokens: 2,
        };
      assert.match(prompt, /public documentation/);
      return { body: { summary: "final" }, tokens: 3 };
    };
    await r.turn(a, "Reply directly", {}, true);
  }
  assert.equal(r.tokens, r.team.length * 6);
  assert.equal(
    events.filter((e) => e.type === "message").length,
    r.team.length,
  );
  assert.equal(
    events.filter((e) => e.text === "Read page" && e.sources?.length === 1)
      .length,
    r.team.length,
  );
});
test("web off and skip prevent network requests even in a folderless chat", async () => {
  for (const web of ["Off", "Ask"]) {
    let count = 0,
      asked = 0;
    const { r } = harness({
      root: "",
      web: () => {
        count++;
      },
    });
    r.settings.web = web;
    r.ask = async () => {
      asked++;
      return "Skip";
    };
    const results = await agentTools.collect(
      r,
      r.team[0],
      [
        { tool: "web_search", query: "test" },
        { tool: "read_file", path: "value.txt" },
      ],
      {},
      r.abort.signal,
    );
    assert.equal(count, 0);
    assert.equal(asked, web === "Off" ? 0 : 1);
    assert.ok(results.every((x) => x.error));
  }
});
test("on-demand file reads respect project boundaries and page large source files", async () => {
  const { r, root } = harness();
  fs.writeFileSync(path.join(root, "large.js"), "x".repeat(105000) + "last");
  fs.writeFileSync(
    path.join(root, "config.json"),
    JSON.stringify({ password: "synthetic-value" }),
  );
  const calls = ["../outside.txt", ".env", "config.json", "large.js"].map(
    (path) => ({ tool: "read_file", path, offset: 105000 }),
  );
  const results = await agentTools.collect(
    r,
    r.team[0],
    calls,
    {},
    r.abort.signal,
  );
  assert.ok(results.slice(0, 3).every((x) => x.error));
  assert.equal(results[3].value.content, "last");
  const base = {};
  await agentTools.collect(
    r,
    r.team[3],
    [{ tool: "read_file", path: "value.txt" }],
    { base },
    r.abort.signal,
  );
  assert.equal(
    w.proposal(root, base, [{ path: "value.txt", content: "2" }])[0].before,
    "0",
  );
});
test("supervised file access prompts before any model sees the added text", async () => {
  const { r } = harness();
  r.settings.mode = "Ask for approval";
  let calls = 0;
  r.call = async () => {
    calls++;
    return { body: { requests: [{ tool: "read_file", path: "value.txt" }] } };
  };
  r.ask = async (_, question, choices, details) => {
    assert.equal(details, "value.txt");
    throw Error("Declined");
  };
  await assert.rejects(r.turn(r.team[2], "Review", {}), /Declined/);
  assert.equal(calls, 1);
});

const { migrate, modes, effective } = require("./permissions");
test("three permission levels migrate old configs without silently granting full access", () => {
  const cfg = migrate({
    team: [{ mode: "Autonomous" }],
    settings: { mode: "Autonomous" },
    presets: [{ settings: { mode: "Planning" }, team: [] }],
  });
  assert.deepEqual(modes, [
    "Ask for approval",
    "Approve for me",
    "Full access",
  ]);
  assert.equal(cfg.settings.mode, modes[1]);
  assert.equal(cfg.team[0].mode, "");
  assert.equal(cfg.presets[0].settings.planOnly, true);
  assert.equal(effective({ mode: modes[1] }, { mode: modes[2] }), modes[1]);
  assert.equal(effective({ mode: modes[2] }, { mode: modes[0] }), modes[0]);
});
test("approve for me performs project edits and web reads without startup approval", async () => {
  const { r, root, events } = harness({
    web: async () => [{ url: "https://example.org/" }],
  });
  r.settings.mode = "Approve for me";
  r.ask = async () => {
    throw Error("unexpected prompt");
  };
  const results = await agentTools.collect(
    r,
    r.team[0],
    [{ tool: "web_search", query: "example" }],
    {},
    r.abort.signal,
  );
  assert.equal(results[0].value.length, 1);
  assert.equal(await r.execute(), "Reviewed and tested");
  assert.equal(w.read(root, "value.txt"), "1");
  assert.equal(
    events.some((e) => e.type === "question"),
    false,
  );
});
test("approve for me prompts before unrestricted test scripts and downloading files", async () => {
  const { r, root } = harness();
  r.settings.mode = "Approve for me";
  r.settings.test = "node --test";
  let prompted = [],
    opened = false;
  r.openDownload = async () => {
    opened = true;
  };
  r.ask = async (_, q) => {
    prompted.push(q);
    if (q.startsWith("Run project")) throw Error("Denied");
    return "Skip";
  };
  await assert.rejects(Run.prototype.check.call(r, r.team[0], root), /Denied/);
  await agentTools.collect(
    r,
    r.team[0],
    [{ tool: "download", url: "https://example.org/file.zip" }],
    {},
    r.abort.signal,
  );
  assert.equal(opened, false);
  assert.equal(prompted.length, 2);
  assert.match(prompted[1], /download/);
});
test("provider resets pick the nearest future window and rolling expiry", () => {
  const { nextReset, resetTime } = require("./reset-time");
  const now = new Date(2026, 11, 14, 21).getTime();
  assert.equal(
    resetTime("Dec 15, 12:30am (America/Los_Angeles)", now),
    new Date(2026, 11, 15, 0, 30).getTime(),
  );
  const windows = {
    week: { reset: new Date(now + 50000).toISOString() },
    five: { reset: new Date(now + 80000).toISOString() },
  };
  assert.match(nextReset(windows, {}, false, now).title, /Weekly/);
  const totals = rolling(
    [{ provider: "Ollama", tokens: 10, time: now - 4000 }],
    now,
    true,
  );
  assert.equal(totals.Ollama.next, now + 18000000 - 4000);
  assert.match(nextReset(null, totals.Ollama, true, now).label, /Next/);
});
