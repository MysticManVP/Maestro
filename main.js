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
  crypto = require("node:crypto"),
  { spawn } = require("node:child_process");
const { detect, bins, exec } = require("./providers"),
  { Run } = require("./engine"),
  w = require("./workspace");
let win,
  db,
  root = "",
  run,
  update;
const repo = "vijaypenmetsa2/Maestro",
  smoke =
    process.argv.includes("--maestro-self-test") ||
    (!app.isPackaged && process.env.MAESTRO_SMOKE);
if (smoke)
  app.setPath(
    "userData",
    fs.mkdtempSync(path.join(os.tmpdir(), "MaestroTest-")),
  );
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
async function checkUpdate() {
  if (!bins.GitHub) return;
  try {
    let r = JSON.parse(
      await exec(
        bins.GitHub,
        ["api", "repos/" + repo + "/releases/latest"],
        os.homedir(),
        AbortSignal.timeout(12000),
      ),
    );
    let a = r.assets.find((x) => x.name === "Maestro-Windows-x64.exe");
    if (
      /^v\d+\.\d+\.\d+$/.test(r.tag_name) &&
      r.tag_name
        .slice(1)
        .localeCompare(app.getVersion(), undefined, { numeric: true }) > 0 &&
      /^sha256:[a-f0-9]{64}$/.test(a?.digest)
    ) {
      update = { tag: r.tag_name, digest: a.digest };
      send({ type: "update", text: update.tag });
    }
  } catch {}
}

const { readQuotas, rolling } = require("./quotas");
let pendingQuota;
function recentUsage() {
  const events = load("providerTotals", []);
  const recent = events.filter((e) => Date.now() - e.time < 604800000);
  if (recent.length !== events.length) save("providerTotals", recent);
  return recent;
}
async function handle(method, d) {
  switch (method) {
    case "quotas": {
      if (smoke && !livePreview) return {};
      pendingQuota ??= readQuotas().finally(() => {
        pendingQuota = null;
      });
      return await pendingQuota;
    }
    case "totals":
      return rolling(recentUsage());
    case "init":
      return {
        version: app.getVersion(),
        config: load("config", null),
        keys: apis.filter((k) => !!load(k, "")),
        bins: detect(),
        ...project(),
      };
    case "config":
      save("config", d);
      break;
    case "open":
      if (Object.hasOwn(links, d)) await shell.openExternal(links[d]);
      break;
    case "login":
      if (["Codex", "Claude", "Antigravity"].includes(d) && bins[d]) {
        spawn(bins[d], d === "Claude" ? ["auth", "login"] : ["login"], {
          detached: true,
          stdio: "ignore",
          cwd: os.homedir(),
        }).unref();
      }
      break;
    case "probe": {
      detect();
      let probe = async (id, args) => {
        try {
          return await exec(
            bins[id],
            args,
            os.homedir(),
            AbortSignal.timeout(15000),
          );
        } catch {
          return "";
        }
      };
      let [models, auth] = await Promise.all([
        probe("Antigravity", ["models"]),

        probe("Claude", ["auth", "status"]),
      ]);
      return { bins, models, claude: /"loggedIn":\s*true/.test(auth) };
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
        root = fs.realpathSync(r.filePaths[0]);
        return project();
      }
      break;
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
      if (!root || run)
        throw Error("Choose a folder and finish any active run first");
      let { global, local } = project();
      run = new Run({
        ...d,
        root,
        send(e) {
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
    case "update": {
      if (!update || run) throw Error("Finish the active run first");
      let folder = fs.mkdtempSync(path.join(os.tmpdir(), "MaestroUpdate-")),
        file = path.join(folder, "Maestro-Windows-x64.exe");
      await exec(
        bins.GitHub,
        [
          "release",
          "download",
          update.tag,
          "-R",
          repo,
          "-p",
          "Maestro-Windows-x64.exe",
          "-D",
          folder,
        ],
        folder,
        AbortSignal.timeout(240000),
      );
      if (
        "sha256:" +
          crypto
            .createHash("sha256")
            .update(fs.readFileSync(file))
            .digest("hex") !==
        update.digest
      )
        throw Error("Update integrity check failed");
      if (run) throw Error("Finish the active run first");
      let err = await shell.openPath(file);
      if (err) throw Error(err);
      app.quit();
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
    if (e.senderFrame === win.webContents.mainFrame) return handle(m, d);
  });
  win.loadFile(path.join(__dirname, "index.html"));
  win.webContents.on("did-finish-load", async () => {
    if (!smoke) {
      setTimeout(checkUpdate, 3000);
      return;
    }
    try {
      await new Promise((r) => setTimeout(r, 1700));
      const js = (s) => win.webContents.executeJavaScript(s);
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
      if (
        !(await js(
          'document.querySelectorAll(".quotaPanel .track").length===6 && !document.querySelector("aside .theme")',
        ))
      )
        throw Error("Missing usage bars");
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
      if (!app.isPackaged && !livePreview)
        fs.writeFileSync(
          "map.png",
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
      app.exit(0);
    } catch (e) {
      console.error(e);
      app.exit(1);
    }
  });
});
app.on("window-all-closed", () => app.quit());
