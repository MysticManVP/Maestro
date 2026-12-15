const { toolEnv } = require("./privacy");
const {
  app,
  BrowserWindow,
  ipcMain,
  dialog,
  safeStorage,
  shell,
} = require("electron");
const { DatabaseSync } = require("node:sqlite"),
  fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os"),
  { spawn } = require("node:child_process");
const { detect, bins } = require("./providers"),
  { Run } = require("./engine"),
  w = require("./workspace");
let win,
  db,
  root = "",
  run,
  update;
const { repo, latest, download } = require("./updater");
const smoke =
  process.argv.includes("--maestro-self-test") ||
  (!app.isPackaged && process.env.MAESTRO_SMOKE);
if (smoke)
  app.setPath(
    "userData",
    fs.mkdtempSync(path.join(os.tmpdir(), "MaestroTest-")),
  );
const testUpdate =
  smoke && !app.isPackaged && process.env.MAESTRO_UPDATE_TEST === "1";
let checkedDownload = false;
const livePreview =
  smoke && !app.isPackaged && process.env.MAESTRO_LIVE_TEST === "1";
const save = (key, value) =>
  db
    .prepare("insert or replace into data values (?,?)")
    .run(key, safeStorage.encryptString(JSON.stringify(value)));
function load(key, fallback) {
  let row = db.prepare("select val from data where id=?").get(key);
  return row
    ? JSON.parse(safeStorage.decryptString(Buffer.from(row.val)))
    : fallback;
}
const send = (e) => {
  if (!win.isDestroyed()) win.webContents.send("event", e);
};
const project = () => ({
  root,
  tests: root ? w.testOptions(root).map((x) => x.label) : [],
  local: load("memory" + root, []),
  global: load("global", []),
  checkpoints: load("cp" + root, []).map(({ time, changes }) => ({
    time,
    diff: w.diff(changes),
  })),
});
const sourceLinks = new Set();
function recordSources(message) {
  if (
    message.type === "tool" &&
    message.status === "done" &&
    Array.isArray(message.sources)
  )
    for (const link of message.sources) sourceLinks.add(link);
}
const apis = ["OpenAI API", "Anthropic API", "Gemini API"];
const links = {
  Codex: "https://developers.openai.com/codex/cli/",
  Claude: "https://code.claude.com/docs/en/setup",
  Antigravity: "https://antigravity.google/",
  Git: "https://git-scm.com/download/win",
  GitHub: "https://cli.github.com/",
  Ollama: "https://ollama.com/download/windows",
  "LM Studio": "https://lmstudio.ai/download",
  Releases: "https://github.com/" + repo + "/releases",
};

let finishSmoke;
let checking,
  installing = false;
function checkUpdate() {
  if (installing) return;
  checking ??= latest(testUpdate ? "0.1.3" : app.getVersion())
    .then((r) => {
      update = r;
      send({ type: "update", text: r?.tag || "" });
      return r?.tag || "";
    })
    .finally(() => {
      checking = null;
    });
  return checking;
}
const { readQuotas, rolling } = require("./quotas");
const {
  connections,
  defaultLM,
  lmAddress,
  listModels,
} = require("./connections");
let pendingQuota, pendingProbe;
function recentUsage() {
  const events = load("providerTotals", []);
  const recent = events.filter((e) => Date.now() - e.time < 604800000);
  if (recent.length !== events.length) save("providerTotals", recent);
  return recent;
}
async function handle(method, d) {
  switch (method) {
    case "quotas": {
      if (smoke && !livePreview)
        return {
          Codex: {
            five: {
              used: 23,
              reset: new Date(Date.now() + 3600000).toISOString(),
            },
            week: {
              used: 53,
              reset: new Date(Date.now() + 3 * 86400000).toISOString(),
            },
          },
        };
      pendingQuota ??= readQuotas((provider, windows) =>
        send({ type: "quota", provider, windows }),
      ).finally(() => {
        pendingQuota = null;
      });
      return await pendingQuota;
    }
    case "totals":
      return rolling(recentUsage(), Date.now(), true);
    case "init":
      return {
        version: app.getVersion(),
        library: load("library", { projects: [], chats: [] }),
        lmBase: load("lmBase", defaultLM),
        config: load("config", null),
        keys: apis.filter((k) => !!load(k, "")),
        bins: detect(),
        ...project(),
      };
    case "config":
      save("config", d);
      break;
    case "source": {
      if (sourceLinks.has(d))
        await shell.openExternal(require("./research").target(d).href);
      break;
    }
    case "open":
      if (Object.hasOwn(links, d)) await shell.openExternal(links[d]);
      break;
    case "login":
      if (["Codex", "Claude", "Antigravity", "GitHub"].includes(d) && bins[d]) {
        spawn(
          bins[d],
          d === "GitHub"
            ? ["auth", "login", "--hostname", "github.com", "--web"]
            : d === "Claude"
              ? ["auth", "login"]
              : ["login"],
          {
            detached: true,
            env: toolEnv(d === "GitHub" ? "github" : "agent"),
            stdio: "ignore",
            cwd: os.homedir(),
          },
        )
          .on("error", () => send({ type: "recheck" }))
          .on("exit", () => send({ type: "recheck" }))
          .unref();
      }
      break;

    case "probe": {
      if (smoke && !livePreview) return { services: {}, lmBase: defaultLM };
      pendingProbe ??= connections(load("lmBase", defaultLM), (k) =>
        load(k, ""),
      ).finally(() => {
        pendingProbe = null;
      });
      return {
        services: await pendingProbe,
        lmBase: load("lmBase", defaultLM),
        bins,
      };
    }
    case "lmServer": {
      if (run) throw Error("Finish the run before changing the server.");
      const base = lmAddress(d.address);
      const service = await listModels("LM Studio", base);
      if (d.save) {
        if (run) throw Error("Finish the run before changing the server.");
        save("lmBase", base);
      }
      return { base, service };
    }
    case "key":
      if (apis.includes(d.name)) save(d.name, d.value.trim());
      break;
    case "folder": {
      if (run) throw Error("Stop the current run first");
      let r = await dialog.showOpenDialog(win, {
        properties: ["openDirectory"],
      });
      if (!r.canceled) {
        if (run) throw Error("Finish the run first.");
        root = fs.realpathSync(r.filePaths[0]);
        const library = load("library", { projects: [], chats: [] });
        library.projects = [
          root,
          ...library.projects.filter((x) => x !== root),
        ];
        save("library", library);
        return { ...project(), library };
      }
      break;
    }
    case "saveChat": {
      const library = load("library", { projects: [], chats: [] });
      if (
        !/^[0-9a-f-]{36}$/.test(d.id) ||
        d.root !== root ||
        !Array.isArray(d.messages)
      )
        throw Error("Invalid chat");
      const existing = library.chats.find((x) => x.id === d.id);
      if (existing && existing.root !== root) throw Error("Project changed");
      const title =
        existing?.title ||
        d.messages
          .find((m) => m.from === "You")
          ?.text?.trim()
          .replace(/\s+/g, " ")
          .slice(0, 90) ||
        "Conversation";
      library.chats = [
        { id: d.id, root, title },
        ...library.chats.filter((x) => x.id !== d.id),
      ];
      save("chat:" + d.id, d.messages);
      save("library", library);
      return library;
    }
    case "openChat": {
      if (run) throw Error("Finish the run first.");
      const library = load("library", { projects: [], chats: [] });
      const row = library.chats.find((x) => x.id === d.id);
      if (d.id && !row) throw Error("Chat missing");
      const target = row ? row.root : d.root;
      if (
        target !== "" &&
        (!library.projects.includes(target) ||
          !fs.existsSync(target) ||
          fs.realpathSync(target) !== target ||
          !fs.statSync(target).isDirectory())
      )
        throw Error("Project moved or unavailable. Open its folder again.");
      const messages = row
        ? load("chat:" + row.id, []).map((m) =>
            m.type === "tool" && m.status === "running"
              ? { ...m, status: "interrupted" }
              : m,
          )
        : [];
      messages.forEach(recordSources);
      root = target;
      return { ...project(), library, messages };
    }
    case "manageChat": {
      if (run) throw Error("Finish the run first.");
      const library = load("library", { projects: [], chats: [] });
      const row = library.chats.find((x) => x.id === d.id);
      if (!row) throw Error("Chat missing");
      if (d.remove) {
        library.chats = library.chats.filter((x) => x !== row);
        db.prepare("delete from data where id=?").run("chat:" + d.id);
      } else if (d.title?.trim()) row.title = d.title.trim().slice(0, 90);
      save("library", library);
      return library;
    }
    case "memory":
      if (d.global || root)
        save(d.global ? "global" : "memory" + root, d.items);
      break;
    case "refresh":
      return project();
    case "rollback": {
      if (run || !root) throw Error("Stop the run first");
      let list = load("cp" + root, []);
      if (!list.length || list[0].time !== d) throw Error("Checkpoint changed");
      w.apply(
        root,
        list[0].changes.map((c) => ({
          ...c,
          before: c.after,
          after: c.before,
        })),
      );
      save("cp" + root, list.slice(1));
      return project();
    }
    case "clear":
      if (!run && root) save("cp" + root, []);
      return project();
    case "answer":
      run?.answer(d);
      break;
    case "switch":
      run?.switch(d);
      break;
    case "stop":
      run?.stop();
      break;
    case "note":
      run?.notes.push(d);
      break;
    case "run": {
      if (d.chatRoot !== root)
        throw Error("Project changed. Reopen the conversation.");
      if (installing) throw Error("Update in progress");
      if (run) throw Error("Choose a folder and finish any active run first");
      const { modes } = require("./permissions");
      if (
        !modes.includes(d.settings.mode) ||
        !Array.isArray(d.team) ||
        d.team.length < 4 ||
        d.team.some((a) => a.mode && !modes.includes(a.mode))
      )
        throw Error("Invalid team or permission mode");
      let { global, local } = project();
      run = new Run({
        ...(smoke
          ? {
              web: async () => [{ title: "Test", url: "https://example.org/" }],
              call: async (_a, prompt) => {
                if (
                  d.goal.startsWith("How would you split") &&
                  !prompt.includes('"toolResults":[{')
                )
                  return {
                    body: {
                      requests: [{ tool: "web_search", query: "test query" }],
                    },
                  };
                if (d.goal.startsWith("Implement the search"))
                  await new Promise((resolve) => {
                    finishSmoke = resolve;
                  });
                return {
                  body: {
                    summary: "Test reply [Example](https://example.org/)",
                  },
                };
              },
            }
          : {}),
        async openDownload(value, signal) {
          const { target, resolvePublic } = require("./research");
          const url = target(value);
          await resolvePublic(url, signal);
          signal.throwIfAborted();
          if (!smoke) await shell.openExternal(url.href);
        },
        goal: d.goal,
        team: d.team,
        settings: d.settings,
        history: d.history,
        routes: d.routes,
        lmBase: load("lmBase", defaultLM),
        root,
        send(e) {
          recordSources(e);
          if (
            e.type === "usage" &&
            e.tokens > 0 &&
            !["Codex", "Claude", "Antigravity"].includes(e.provider)
          ) {
            const values = recentUsage();
            values.push({
              time: Date.now(),
              provider: e.provider,
              tokens: e.tokens,
            });
            save("providerTotals", values);
          }
          send(e);
        },
        memory: [...global, ...local]
          .filter((x) => x.enabled)
          .map((x) => x.text),
        getKey: (k) => load(k, ""),
        snapshot: (changes) => {
          save(
            "cp" + root,
            [{ changes, time: Date.now() }, ...load("cp" + root, [])].slice(
              0,
              10,
            ),
          );
          send({ type: "snapshot" });
        },
      });
      run
        .execute()
        .then(
          (text) => send({ type: "done", text }),
          (e) =>
            send({
              type: "done",
              text: e.name === "AbortError" ? "Stopped" : e.message,
              error: true,
            }),
        )
        .finally(() => {
          run = null;
        });
      break;
    }

    case "checkUpdate":
      return checkUpdate();
    case "update": {
      if (installing || run) throw Error("Finish the active operation first.");
      if (!update || d !== update.tag) throw Error("Check for updates again.");
      installing = true;
      try {
        const file = await download(update, (percent) =>
          send({ type: "download", percent }),
        );
        if (smoke) {
          checkedDownload = true;
          fs.unlinkSync(file);
          fs.rmdirSync(path.dirname(file));
          return;
        }
        const error = await shell.openPath(file);
        if (error) throw Error(error);
        app.quit();
      } finally {
        installing = false;
      }
      break;
    }
  }
}
if (!app.requestSingleInstanceLock()) app.quit();
app.on("second-instance", () => {
  if (win) {
    win.restore();
    win.focus();
  }
});
app.whenReady().then(() => {
  db = new DatabaseSync(path.join(app.getPath("userData"), "maestro.sqlite"));
  db.exec("create table if not exists data (id text primary key,val blob)");
  win = new BrowserWindow({
    width: 1440,
    height: 940,
    minWidth: 1100,
    minHeight: 750,
    show: !smoke,
    autoHideMenuBar: true,
    backgroundColor: "#101010",
    webPreferences: {
      backgroundThrottling: !smoke,
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (e) => e.preventDefault());
  win.webContents.session.setPermissionRequestHandler((_, __, cb) => cb(false));
  win.on("close", () => run?.stop());
  ipcMain.handle("request", (e, m, d) => {
    if (
      e.sender === win.webContents &&
      e.senderFrame === win.webContents.mainFrame &&
      e.senderFrame.url ===
        require("node:url").pathToFileURL(path.join(__dirname, "index.html"))
          .href
    )
      return handle(m, d);
    throw Error("Unexpected IPC source");
  });
  win.loadFile(path.join(__dirname, "index.html"));
  win.webContents.on("did-finish-load", async () => {
    if (!smoke) {
      const check = () =>
        checkUpdate()?.catch(() => send({ type: "checkFailed" }));
      setTimeout(check, 3000);
      setInterval(check, 6 * 60 * 60 * 1000).unref();
      return;
    }
    try {
      await new Promise((r) => setTimeout(r, 1700));
      const js = (s, gesture = false) =>
        win.webContents.executeJavaScript(s, gesture);
      if (livePreview) {
        for (
          let i = 0;
          i < 45 && (await js('!!document.querySelector(".quotaPanel .spin")'));
          i++
        )
          await new Promise((r) => setTimeout(r, 500));
        if (
          !(await js(
            'document.querySelectorAll(".quotaPanel .track:not(.unknown)").length === 6',
          ))
        )
          throw Error("Expected six live quota readings");
      }
      if (!app.isPackaged)
        fs.writeFileSync(
          livePreview ? "preview-live.png" : "preview.png",
          (await win.webContents.capturePage()).toPNG(),
        );

      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      if (
        !(await js(
          '!!document.querySelector(".dark .chat textarea") && !document.querySelector(".canvas")',
        ))
      )
        throw Error("Missing chat");
      if (livePreview) {
        await js('document.querySelector("header select").showPicker()', true);
        await wait(1100);
        fs.writeFileSync(
          "permissions-live.png",
          (await win.webContents.capturePage()).toPNG(),
        );
        win.webContents.sendInputEvent({ type: "keyDown", keyCode: "Escape" });
        win.webContents.sendInputEvent({ type: "keyUp", keyCode: "Escape" });
        await wait(100);
      }
      if (
        !(await js(
          'document.querySelectorAll(".quotaPanel .track").length===6 && !document.querySelector("aside .theme")',
        ))
      )
        throw Error("Missing usage bars");
      if (
        !livePreview &&
        !(await js(
          'document.querySelector(".quotaItem .providerLabel small")?.innerText.startsWith("Resets ")',
        ))
      )
        throw Error("Missing next reset");
      await js('document.querySelector(".showAll").click()');
      await wait(100);
      if (
        !(await js(
          'document.querySelectorAll(".quotaPanel .track").length===16',
        ))
      )
        throw Error("Provider expansion failed");
      await js('document.querySelector(".showAll").click()');
      await js('document.querySelector(".suggestions button").click()');
      await wait(100);
      await js('document.querySelector(".mapTrigger").click()');
      await wait(600);
      if (
        !(await js(
          'document.querySelectorAll("dialog[open] .node").length===6 && document.querySelector(".node").getBoundingClientRect().width > 130',
        ))
      )
        throw Error("Map did not open");
      if (!(await js('!!document.querySelector(".modelPicker select")')))
        throw Error("Missing model selector");
      if (livePreview) {
        for (
          let i = 0;
          i < 40 &&
          (await js('!!document.querySelector(".modelPicker .spin")'));
          i++
        )
          await wait(400);
        if (
          !(await js(
            'document.querySelector(".modelPicker select").options.length>1',
          ))
        )
          throw Error("No Codex models");
        await js(
          'document.querySelector(".modelPicker select").showPicker()',
          true,
        );
        await wait(1300);
        fs.writeFileSync(
          "models-live.png",
          (await win.webContents.capturePage()).toPNG(),
        );
        win.webContents.sendInputEvent({ type: "keyDown", keyCode: "Escape" });
        win.webContents.sendInputEvent({ type: "keyUp", keyCode: "Escape" });
        await wait(150);
      }
      if (!app.isPackaged && !livePreview)
        fs.writeFileSync(
          "map-test.png",
          (await win.webContents.capturePage()).toPNG(),
        );
      await js('document.querySelector(".closeMap").click()');
      await wait(120);
      if (await js('!!document.querySelector("dialog")'))
        throw Error("Map did not close");
      if (
        !(await js(
          'document.querySelector(".compose textarea").value.startsWith("@Planner")',
        ))
      )
        throw Error("Draft lost on close");

      for (let label of [
        "Board",
        "Usage",
        "Memory",
        "Skills",
        "Checkpoints",
        "Presets",
        "Connections",
        "Settings",
        "Chat",
      ]) {
        await js(
          'Array.from(document.querySelectorAll("button.nav")).find(b=>b.innerText.trim().startsWith("' +
            label +
            '")).click()',
        );
        await new Promise((r) => setTimeout(r, 120));
        let found = await js(
          'document.querySelector("header h2").innerText==="' + label + '"',
        );
        if (!found) throw Error("Empty page");
        if (label === "Connections") {
          for (
            let i = 0;
            i < 45 &&
            (await js('document.querySelector(".configureLM")?.disabled'));
            i++
          )
            await wait(400);
          if (livePreview) {
            console.log(
              await js(
                'Array.from(document.querySelectorAll(".connection")).map(x=>[x.dataset.provider,x.querySelector(".connectionState").innerText])',
              ),
            );
            await wait(1100);
            fs.writeFileSync(
              "connections-live.png",
              (await win.webContents.capturePage()).toPNG(),
            );
          }
          await js('document.querySelector(".configureLM").click()');
          await wait(200);
          if (!(await js('!!document.querySelector(".lmDialog[open] input")')))
            throw Error("Missing LM Studio server dialog");

          if (livePreview) {
            await js(
              'document.querySelector(".lmDialog .row:last-child button").click()',
            );
            for (let i = 0; i < 25; i++) {
              await wait(250);
              if (
                !(await js(
                  'document.querySelector(".lmDialog button").disabled',
                ))
              )
                break;
            }
            console.log(
              await js(
                'document.querySelector(".lmDialog [role=status]").innerText',
              ),
            );
            await wait(500);
            fs.writeFileSync(
              "server-live.png",
              (await win.webContents.capturePage()).toPNG(),
            );
          }
          await js('document.querySelector(".lmDialog button").click()');
        }
        if (label === "Settings") {
          await js(
            'document.querySelector(".theme button:last-child").click()',
          );
          await wait(100);
          if (await js('!!document.querySelector(".dark")'))
            throw Error("Light theme failed");
          await js('document.querySelector(".theme button").click()');
        }
        await new Promise((r) => setTimeout(r, 150));
      }
      // Exercise the real composer and approval UI without sending a model prompt.
      const typeMessage = async (text) => {
        await js(
          '(()=>{const el=document.querySelector(".compose textarea");Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,"value").set.call(el,' +
            JSON.stringify(text) +
            ');el.dispatchEvent(new Event("input",{bubbles:true}))})()',
        );
        await wait(100);
      };
      await typeMessage("/ag");
      if (
        !(await js(
          'document.querySelector(".suggestMenu button")?.innerText.includes("/agents")',
        ))
      )
        throw Error("Command suggestions failed");
      await typeMessage("@Worker");
      if (
        !(await js(
          'document.querySelectorAll(".suggestMenu button").length===3',
        ))
      )
        throw Error("Mention suggestions failed");
      await typeMessage(
        "How would you split work on a search filter and its tests?",
      );
      await js('document.querySelector(".composeActions .primary").click()');
      await wait(150);
      if (
        !(await js(
          'document.querySelector("header select").value==="Approve for me"&&document.querySelector("header select").options.length===3&&!document.querySelector(".inlineDecision")',
        ))
      )
        throw Error("Unexpected startup prompt or permission choices");
      await wait(350);
      if (
        !(await js(
          'document.querySelector(".assistantReply .sourceLink")?.title==="https://example.org/"',
        ))
      )
        throw Error("Missing source");
      if (
        !(await js(
          'document.querySelector(".feed")?.innerText.includes("Test reply")',
        ))
      )
        throw Error("Chat-only response failed");
      // Use synthetic run events to test the transcript without external tools.
      await typeMessage(
        "Implement the search filter and cover the edge cases.",
      );
      await js('document.querySelector(".composeActions .primary").click()');
      await wait(250);
      send({
        type: "question",
        id: "3",
        text: "Approve changes?",
        details: "Search",
        qid: 999,
        choices: ["Approve", "Stop"],
      });
      await wait(150);
      await js('document.querySelector(".inlineDecision .primary").click()');
      await wait(150);
      send({
        type: "message",
        id: "1",
        text: "I’ll split the work into two tasks so the filter and its tests can proceed in parallel.",
      });
      send({ type: "handoff", id: "1", to: "0", text: "Plan sent" });
      send({
        type: "message",
        id: "4",
        text: "Private progress report",
        lesson: "Test lesson",
      });
      for (const [id, title] of [
        ["3", "Implement case-insensitive filtering"],
        ["4", "Cover empty input and mixed case"],
      ]) {
        send({ type: "task", id, key: id, text: title, stage: "Active" });
        send({ type: "status", id, text: "Working", activity: title });
      }
      send({
        type: "tool",
        id: "3",
        text: "Read",
        detail: "src/search.ts",
        status: "running",
        key: "sample",
      });
      await wait(150);
      if (
        !(await js(
          'document.querySelector(".toolRow")?.innerText.includes("src/search.ts")',
        ))
      )
        throw Error("Tool event missing");
      if (
        !(await js(
          'document.querySelector(".liveTitle")?.innerText.includes("2 subagents working")',
        ))
      )
        throw Error("Wrong active count");
      if (
        !(await js(
          '!/(Private progress report|Plan sent|Save lesson|I’ll split)/.test(document.querySelector(".feed").innerText)',
        ))
      )
        throw Error("Team reports leaked into chat");
      await js(
        'Array.from(document.querySelectorAll(".workToggle")).at(-1).click()',
      );
      await wait(100);
      if (
        !(await js(
          'document.querySelector(".feed").innerText.includes("Private progress report")',
        ))
      )
        throw Error("Work details missing");
      await js(
        'Array.from(document.querySelectorAll(".workToggle")).at(-1).click()',
      );

      await wait(400);
      if (!app.isPackaged && !livePreview)
        fs.writeFileSync(
          "chat-test.png",
          (await win.webContents.capturePage()).toPNG(),
        );
      send({ type: "status", id: "3", text: "Ready" });
      send({
        type: "diff",
        id: "3",
        text: "--- search.ts\n+++ search.ts\n+const query = input.trim()",
      });
      await wait(180);
      if (
        !(await js(
          'document.querySelector(".liveTitle")?.innerText.includes("1 subagent working") && !!document.querySelector(".changes")',
        ))
      )
        throw Error("Activity or diff missing");
      send({ type: "status", id: "4", text: "Ready" });
      finishSmoke();
      await wait(220);
      if (await js('!!document.querySelector(".liveTitle")'))
        throw Error("Activity still running");

      if (
        !(await js(
          'document.querySelectorAll(".assistantReply").length===2&&!/(Plan sent|Reply received|Private progress report|Save lesson)/.test(document.querySelector(".feed").innerText)',
        ))
      )
        throw Error("Expected one reply per turn");
      await js('document.querySelector(".newChat").click()');
      await wait(150);
      if (
        !(await js(
          '!!document.querySelector(".welcome")&&!document.querySelector(".feed")',
        ))
      )
        throw Error("New chat failed");
      await js('document.querySelector(".thread button").click()');
      await wait(200);
      if (
        !(await js(
          'document.querySelector(".feed")?.innerText.includes("Test reply")',
        ))
      )
        throw Error("Chat restore failed");
      const sampleRoot = fs.realpathSync(app.getPath("userData"));
      const savedLibrary = load("library", null);
      save("library", { ...savedLibrary, projects: [sampleRoot] });
      const sampleId = crypto.randomUUID();
      await handle("openChat", { root: sampleRoot });
      await handle("saveChat", {
        id: sampleId,
        root: sampleRoot,
        messages: [{ from: "You", text: "Project sample" }],
      });
      await handle("openChat", { root: "" });
      const reopened = await handle("openChat", { id: sampleId });
      if (
        reopened.root !== sampleRoot ||
        reopened.messages.length !== 1 ||
        reopened.messages[0].text !== "Project sample"
      )
        throw Error("Project chat mixed");
      await handle("manageChat", { id: sampleId, title: "Renamed" });
      const remaining = await handle("manageChat", {
        id: sampleId,
        remove: true,
      });
      if (remaining.chats.length !== 1 || load("chat:" + sampleId, null))
        throw Error("Delete failed");
      await handle("openChat", { root: "" });
      if (testUpdate) {
        delete process.env.GH_TOKEN;
        delete process.env.GITHUB_TOKEN;
        process.env.PATH = "";
        bins.GitHub = null;
        await checkUpdate();
        await wait(200);
        await js('document.querySelector("header .primary").click()');
        for (let i = 0; i < 240 && !checkedDownload; i++) await wait(500);
        if (!checkedDownload) throw Error("Anonymous update button failed");
        console.log(
          "Anonymous update button verified " +
            update.tag +
            " with " +
            update.digest,
        );
      }
      app.exit(0);
    } catch (e) {
      console.error(e);
      app.exit(1);
    }
  });
});
app.on("window-all-closed", () => app.quit());
