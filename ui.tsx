import { Action, Answer, ActivityPanel } from "./chat";
import { useState as state, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  ReactFlow,
  Background,
  Handle,
  Position,
  Controls,
  applyNodeChanges,
  addEdge,
  MarkerType,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import "./style.css";
import {
  Activity,
  Workflow,
  Columns3,
  ChartNoAxesCombined,
  Brain,
  BookOpen,
  History,
  Layers,
  Plug,
  Settings,
  FolderOpen,
  Plus,
  Square,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Command,
  Scan,
  Ellipsis,
  Trash2,
  Crown,
  ClipboardList,
  ShieldCheck,
  Code2,
  Boxes,
  X,
  SquarePen,
  Search,
  Folder,
  Sun,
  Moon,
  MessageCircle,
  ArrowUpRight,
  Check,
  Clock3,
  RefreshCw,
  Terminal,
  GitBranch,
  SlidersHorizontal,
  Save,
  Users,
  Download,
  Undo2,
  Network,
} from "lucide-react";
const bridge = (window as any).maestro;
const modes = ["Supervised", "Manual", "Autonomous", "Planning"];
const providers = [
  "Codex",
  "Claude",
  "Antigravity",
  "Ollama",
  "LM Studio",
  "OpenAI API",
  "Anthropic API",
  "Gemini API",
];
const views = {
  Chat: MessageCircle,
  Board: Columns3,
  Usage: ChartNoAxesCombined,
  Memory: Brain,
  Skills: BookOpen,
  Checkpoints: History,
  Presets: Layers,
  Connections: Plug,
  Settings,
};
const colors = [
  "#7155e8",
  "#257ddd",
  "#13977b",
  "#ca7640",
  "#a65ac8",
  "#5173bf",
];
const initial = [
  "Manager",
  "Planner",
  "Reviewer",
  "Worker 1",
  "Worker 2",
  "Worker 3",
].map((role, i) => ({
  id: String(i),
  role,
  model: "",
  provider: providers[[0, 1, 0, 2, 1, 0][i]],
  effort: ["high", "high", "high", "medium", "medium", "medium"][i],
  instructions: "",
  mode: "",
  position: {
    x: [245, 55, 435, 0, 245, 490][i],
    y: [0, 160, 160, 325, 325, 325][i],
  },
}));
const routes = ["01", "02", "13", "14", "25"].map((x) => ({
  id: x,
  source: x[0],
  target: x[1],
}));
const defaults = {
  team: initial,
  edges: routes,
  settings: {
    mode: "Supervised",
    extra: 2,
    minutes: 30,
    tokens: 0,
    dollars: 0,
    retries: 2,
    dark: true,
    chatTheme: true,
  },
  presets: [],
};
const icons = [Crown, ClipboardList, ShieldCheck, Code2, Boxes, Terminal];
function Avatar({ i }) {
  let Icon = icons[i % 6] || Code2;
  return (
    <span className="avatar" style={{ color: colors[i % 6] }}>
      <Icon size={19} />
    </span>
  );
}
function Card({ data: { a, i, selected, status, task } }) {
  return (
    <div className={"node " + (selected ? "chosen" : "")}>
      <Handle type="target" position={Position.Top} />
      <div className="row">
        <Avatar i={i} />
        <div className="grow">
          <strong>{a.role}</strong>
          <small>
            {a.provider} · {a.effort || "Default"}
          </small>
        </div>
        <span className={"dot " + status} />
      </div>
      <div className="nodetail">{task || status || "Idle"}</div>
      <Handle type="source" position={Position.Bottom} />
    </div>
  );
}
const nodeTypes = { agent: Card };
function Graph({ team, edges, selected, select, stats, update, flow, busy }) {
  const [nodes, setNodes] = state<any[]>(
    team.map((a) => ({
      id: a.id,
      type: "agent",
      position: a.position,
      data: {},
    })),
  );
  useEffect(() => {
    setNodes((old) =>
      team.map(
        (a) =>
          old.find((n) => n.id === a.id) || {
            id: a.id,
            type: "agent",
            position: a.position,
            data: {},
          },
      ),
    );
  }, [team]);
  return (
    <ReactFlow
      nodes={nodes.map((n, i) => ({
        ...n,
        data: {
          a: team.find((a) => a.id === n.id) || team[0],
          i,
          selected: n.id === selected,
          ...stats[n.id],
        },
      }))}
      nodeTypes={nodeTypes}
      edges={edges
        .filter(
          (e) =>
            team.some((a) => a.id === e.target) &&
            team.some((a) => a.id === e.source),
        )
        .map((e) => {
          let live = flow === e.id || stats[e.target]?.status === "Working";
          return {
            ...e,
            animated: live,
            style: {
              stroke: live ? "#7259e7" : "#aeb6c8",
              strokeWidth: live ? 2.5 : 1.65,
            },
            markerEnd: {
              type: MarkerType.ArrowClosed,
              color: live ? "#7259e7" : "#aeb6c8",
            },
          };
        })}
      onNodesChange={(changes) =>
        setNodes((old) => applyNodeChanges(changes, old))
      }
      onNodeDragStop={(_, n) =>
        update({
          team: team.map((a) =>
            a.id === n.id ? { ...a, position: n.position } : a,
          ),
        })
      }
      onNodeClick={(_, n) => select(n.id)}
      onConnect={(c) => {
        if (!busy && c.source !== c.target)
          update({ edges: addEdge(c, edges) });
      }}
      onEdgeDoubleClick={(_, e) =>
        !busy && update({ edges: edges.filter((x) => x.id !== e.id) })
      }
      fitView
      fitViewOptions={{ padding: 0.12, maxZoom: 1.14 }}
      minZoom={0.2}
      maxZoom={1.7}
      deleteKeyCode={null}
      proOptions={{ hideAttribution: true }}
    >
      <Background gap={20} size={1.1} color="var(--grid)" />
      <Controls showInteractive={false} />
    </ReactFlow>
  );
}
function AgentMap({ close, children }) {
  const [visible, setVisible] = state(false);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    // React Flow needs the open dialog's size for its initial fit.
    setVisible(true);
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="mapDialog"
      aria-label="Agent map"
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <button
        className="closeMap"
        aria-label="Close agent map"
        title="Close (Esc)"
        onClick={close}
      >
        <X />
      </button>
      {visible && children}
    </dialog>
  );
}

function UsageMeters({ name, quotas, totals, limits }) {
  const local = providers.indexOf(name) >= 3;
  return (
    <div className="meters">
      {["five", "week"].map((key, i) => {
        let value = quotas[name]?.[key],
          used = value?.used,
          limit = limits[name]?.[key],
          tokens = totals[name]?.[key] || 0;
        if (local && limit > 0) used = (100 * tokens) / limit;
        let label = i ? "Week" : "5h";
        let display =
          used != null
            ? Math.round(used) + "%"
            : local
              ? Intl.NumberFormat("en", { notation: "compact" }).format(
                  tokens,
                ) + " tok"
              : "—";
        let title = local
          ? tokens.toLocaleString() +
            " tokens in Maestro" +
            (limit
              ? " of " + limit.toLocaleString()
              : " · Set a target in Usage")
          : value
            ? "Used " +
              display +
              (value.reset ? " · Resets " + value.reset : "")
            : "Unavailable · Check Connections";
        return (
          <div className="meter" key={key} title={title}>
            <span>
              {label}
              <b>{display}</b>
            </span>
            <div
              className={"track " + (used == null ? "unknown" : "")}
              aria-label={name + " " + label + " " + title}
            >
              <i
                style={{
                  width: Math.min(100, used || 0) + "%",
                  background:
                    used >= 90 ? "#ef855c" : used >= 75 ? "#d6ac59" : undefined,
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function ModelPicker({ agent, info, onChange, probing, refresh }) {
  const name = agent.provider,
    items = info.services?.[name]?.models || [],
    native = providers.indexOf(name) < 3;
  return (
    <div className="modelPicker">
      <label>
        Model
        <select
          aria-label="Model"
          value={agent.model}
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="" disabled={!native}>
            {native
              ? "Provider default"
              : items.length
                ? "Choose a model"
                : probing
                  ? "Checking models…"
                  : "No models available"}
          </option>
          {agent.model && !items.some((x) => x.id === agent.model) && (
            <option value={agent.model}>{agent.model} · saved</option>
          )}
          {items.map((m) => (
            <option key={m.id} value={m.id} title={m.id}>
              {m.label}
            </option>
          ))}
        </select>
      </label>
      <button
        aria-label="Refresh models"
        title="Refresh models"
        disabled={probing}
        onClick={() => refresh(false)}
      >
        <RefreshCw className={probing ? "spin" : ""} />
      </button>
      {!probing && !items.length && <small>Check {name} in Connections.</small>}
    </div>
  );
}
function ServerDialog({ base, close, saved }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [address, setAddress] = state(base),
    [pending, setPending] = state(false),
    [result, setResult] = state("");
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  async function test(save) {
    setPending(true);
    setResult("");
    try {
      const r = await bridge.call("lmServer", { address, save });
      if (save) {
        saved(r);
        close();
      } else
        setResult("Connected · " + r.service.models.length + " models found");
    } catch (e) {
      setResult(
        "Could not connect. Check the address and make sure the server is running. " +
          String(e).split("Error: ").pop(),
      );
    } finally {
      setPending(false);
    }
  }
  return (
    <dialog
      className="dialog lmDialog"
      aria-label="LM Studio server"
      ref={ref}
      onCancel={close}
    >
      <div className="row">
        <h2>LM Studio server</h2>
        <span className="spacer" />
        <button aria-label="Close" onClick={close}>
          <X />
        </button>
      </div>
      <p>
        Paste the server URL from LM Studio’s Developer tab. Maestro uses this
        address for model discovery and chat. Only use a server you trust.
      </p>
      <label>
        Server address
        <input
          autoFocus
          value={address}
          disabled={pending}
          placeholder="http://localhost:1234"
          onChange={(e) => {
            setAddress(e.target.value);
            setResult("");
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") test(true);
          }}
        />
      </label>
      <p role="status">{pending ? "Checking server…" : result}</p>
      <div className="row">
        <button disabled={pending} onClick={() => test(false)}>
          Test connection
        </button>
        <span className="spacer" />
        <button
          disabled={pending || !address.trim()}
          className="primary"
          onClick={() => test(true)}
        >
          Save and connect
        </button>
      </div>
    </dialog>
  );
}
function App() {
  const [pendingText, setPartial] = state<any>({});
  const [serverOpen, server] = state(false);
  const probeID = useRef(0);

  const [quotas, setQuotas] = state<any>({}),
    [totals, setTotals] = state<any>({}),
    [loadingLimits, setLoadingLimits] = state(false),
    [moreProviders, more] = state(false),
    [lastRead, setLastRead] = state("");
  const lastSync = useRef(0);
  const syncTimer = useRef<any>(null);
  const syncUsage = async (force = false) => {
    const counts = await call("totals");
    if (counts) setTotals(counts);
    if (!force && Date.now() - lastSync.current < 10000) {
      clearTimeout(syncTimer.current);
      syncTimer.current = setTimeout(
        () => syncUsage(true),
        10000 - (Date.now() - lastSync.current),
      );
      return;
    }
    clearTimeout(syncTimer.current);
    lastSync.current = Date.now();
    setLoadingLimits(true);
    const report = await call("quotas");
    if (report) {
      setQuotas(report);
      setLastRead(new Date().toTimeString().slice(0, 8));
    }
    setLoadingLimits(false);
  };
  useEffect(() => {
    syncUsage();
    const tick = () => {
      if (!document.hidden) syncUsage();
    };
    const timer = setInterval(tick, 60000);
    window.addEventListener("focus", tick);
    return () => {
      clearTimeout(syncTimer.current);
      clearInterval(timer);
      window.removeEventListener("focus", tick);
    };
  }, []);

  const [mapOpen, showMap] = state(false);
  const input = useRef<HTMLTextAreaElement>(null);

  const [fallback, setFallback] = state({
    provider: "Codex",
    model: "",
    effort: "",
  });
  const [info, I] = state<any>({
      bins: {},
      local: [],
      global: [],
      keys: [],
      checkpoints: [],
      tests: [],
    }),
    [cfg, C] = state<any>(defaults),
    [ready, R] = state(false),
    [page, P] = state("Chat"),
    [sel, S] = state("0"),
    [tab, T] = state("Setup"),
    [busy, B] = state(false),
    [stats, D] = state<any>({}),
    [tasks, K] = state<any>({}),
    [chat, H] = state<any[]>([]),
    [chatId, setChatId] = state<string>(() => crypto.randomUUID()),
    [search, filterChats] = state(""),
    [editing, manage] = state<any>(null),
    [collapsed, collapse] = state<any>({}),
    [msg, M] = state(""),
    [questions, Q] = state<any[]>([]),
    [err, E] = state(""),
    [flow, F] = state(""),
    [memory, N] = state(""),
    [scope, G] = state(false),
    [preset, V] = state(""),
    [test, J] = state(""),
    [modal, L] = state(""),
    [version, U] = state(""),
    [progress, setProgress] = state<number | null>(null),
    [updateStatus, updateStatusSet] = state(""),
    [revision, Y] = state(0),
    [api, A] = state<any>({}),
    [probing, Z] = state(false);
  const feed = useRef<any>(null);
  let { team, settings: s, edges, presets } = cfg,
    a = team.find((t) => t.id === sel) || team[0],
    st = stats[a.id] || {},
    q = questions[0];
  function update(o) {
    C((c) => ({ ...c, ...o }));
  }
  function setting(o) {
    update({ settings: { ...s, ...o } });
  }
  function edit(o) {
    update({ team: team.map((x) => (x.id === a.id ? { ...a, ...o } : x)) });
  }
  const call = async (method, d?: any) => {
    try {
      return await bridge.call(method, d);
    } catch (e) {
      E(String(e));
      if (method === "run") B(false);
    }
  };
  const refresh = async () => {
    let r = await call("refresh");
    if (r) I((old) => ({ ...old, ...r }));
  };
  useEffect(() => {
    if (page !== "Connections") return;
    if (ready) probe(false);
    const check = () => probe(false);
    window.addEventListener("focus", check);
    return () => window.removeEventListener("focus", check);
  }, [page]);
  useEffect(() => {
    if (!busy) return;
    const timer = setInterval(() => syncUsage(), 30000);
    return () => clearInterval(timer);
  }, [busy]);

  const chatConsent = useRef("");
  const began = useRef(0),
    follow = useRef(true),
    roster = useRef(team);
  roster.current = team;
  function inspect(id, tab) {
    S(id);
    T(tab);
    showMap(true);
  }
  const addChat = (m) =>
    H((old) => [
      ...old,
      {
        ...m,
        role:
          roster.current.find((t) => t.id === m.id)?.role ||
          m.agent?.role ||
          "Maestro",
        toRole: roster.current.find((t) => t.id === m.to)?.role,
        elapsed: Date.now() - began.current,
      },
    ]);

  useEffect(() => {
    call("init").then((v) => {
      if (v) {
        I(v);
        if (v.config) {
          if (!v.config.settings.chatTheme)
            Object.assign(v.config.settings, { dark: true, chatTheme: true });
          C(v.config);
        }
        R(true);
        probe(false);
      }
    });
    bridge.listen((e) => {
      let { type, id, text } = e;
      if (type === "quota") {
        setQuotas((old) => ({ ...old, [e.provider]: e.windows }));
        return;
      }
      if (type === "tool") {
        if (e.text === "Run" && e.status === "running")
          D((old) => ({
            ...old,
            [id]: { ...old[id], command: e.key, output: "" },
          }));
        H((old) => {
          const i = old.findIndex((m) => m.type === "tool" && m.key === e.key);
          const row = {
            ...e,
            role: roster.current.find((t) => t.id === id)?.role || "Maestro",
          };
          return i < 0 ? [...old, row] : old.map((m, k) => (k === i ? row : m));
        });
        return;
      }
      if (type === "partial") {
        setPartial((old) => ({ ...old, [id]: text }));
        return;
      }
      if (type === "message" || type === "status")
        setPartial((old) => {
          if (!old[id]) return old;
          let next = { ...old };
          delete next[id];
          return next;
        });
      if (type === "done") {
        setPartial({});
        H((old) =>
          old.map((m) =>
            m.type === "tool" && m.status === "running"
              ? { ...m, status: "ended" }
              : m,
          ),
        );
      }
      if (type === "usage") syncUsage();
      if (type === "recheck") probe(true);
      if (type === "download") return setProgress(e.percent);
      if (type === "checkFailed")
        return updateStatusSet("Could not reach GitHub. Try again later.");
      if (type === "update") {
        U(text);
        updateStatusSet(text ? "Available · " + text : "You’re up to date.");
        return;
      }
      if (type === "done") {
        syncUsage();
        B(false);
        Q([]);
        K((old) =>
          Object.fromEntries(
            Object.entries(old).map(([k, t]: any) => [
              k,
              { ...t, blocked: e.error },
            ]),
          ),
        );
        D((old) =>
          Object.fromEntries(
            Object.entries(old).map(([k, t]: any) => [
              k,
              { ...t, status: "Idle", task: "" },
            ]),
          ),
        );
        addChat(e);
        return refresh();
      }
      if (type === "snapshot") return refresh();
      if (type === "question") {
        showMap(false);
        return Q((old) => [...old, e]);
      }
      if (
        type === "check" ||
        type === "files" ||
        type === "spawn" ||
        (type === "diff" && text) ||
        (type === "handoff" && text !== "Assigned" && text !== "Submitted")
      )
        addChat(e);

      if (type === "spawn") {
        C((c) => ({
          ...c,
          team: [...c.team, e.agent],
          edges: [...c.edges, { id: "spawn" + id, source: "0", target: id }],
        }));
        return;
      }
      if (type === "route") {
        C((c) => ({
          ...c,
          team: c.team.map((t) => (t.id === id ? e.agent : t)),
        }));
        addChat({ ...e, text: "Switched to " + e.agent.provider });
        return;
      }
      if (type === "handoff") {
        let name = id + "-" + e.to;
        F(name);
        setTimeout(() => F((x) => (x === name ? "" : x)), 2500);
        return;
      }
      if (type === "message") addChat(e);
      if (type === "task") K((old) => ({ ...old, [e.key]: e }));
      D((old) => {
        let o = { ...old[id] };
        if (type === "task") o.task = text;
        if (type === "status") {
          o.status = text;
          o.activity = e.activity;
          o.since = Date.now();
          o.provider = e.provider;
          o.size = e.size || o.size;
        }
        if (type === "usage") {
          o.tokens = (o.tokens || 0) + e.tokens;
          o.cost = (o.cost || 0) + e.cost;
        }
        if (type === "log" && o.status === "Testing")
          o.output = ((o.output || "") + text).slice(-5000);
        if (type === "log" || type === "diff" || type === "message")
          o[type] = ((o[type] || "") + text + "\n").slice(-50000);
        return { ...old, [id]: o };
      });
    });
  }, []);
  useEffect(() => {
    if (ready)
      call("config", {
        ...cfg,
        team: team.filter((t) => !t.id.startsWith("extra")),
        edges: edges.filter((e) => !e.target.startsWith("extra")),
      });
  }, [cfg, ready]);
  useEffect(() => {
    if (feed.current && follow.current)
      feed.current.scrollTop = feed.current.scrollHeight;
  }, [chat, page, modal, q, pendingText]);
  const library = info.library || { projects: [], chats: [] };
  const saved = useRef<any>(null);
  useEffect(() => {
    if (!ready || !chat.length || chat === saved.current) return;
    saved.current = chat;
    call("saveChat", { id: chatId, root: info.root, messages: chat }).then(
      (library) => {
        if (library) I((old) => ({ ...old, library }));
      },
    );
  }, [chat, chatId, ready]);
  async function openChat(root, id = "") {
    if (busy) return;
    const r = await call("openChat", { root, id });
    if (!r) return;
    I((old) => ({ ...old, ...r, messages: undefined }));
    J(r.tests[0] || "");
    reset(id, r.messages);
  }
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (!e.ctrlKey || e.altKey || mapOpen || modal) return;
      if (e.key.toLowerCase() === "n" && !busy) {
        e.preventDefault();
        reset();
      }
      if (e.key.toLowerCase() === "k") {
        e.preventDefault();
        document.querySelector<HTMLInputElement>(".findChat input")?.focus();
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [mapOpen, modal, busy, team, edges]);
  async function changeChat(remove = false) {
    const library = await call("manageChat", {
      id: editing.id,
      title: editing.title,
      remove,
    });
    if (!library) return;
    I((old) => ({ ...old, library }));
    if (remove && chatId === editing.id) reset();
    manage(null);
  }
  const folder = async () => {
    let r = await call("folder");
    if (r) {
      I((o) => ({ ...o, ...r }));
      J(r.tests[0] || "");
      reset();
      if (!info.root) M(msg);
      return true;
    }
  };
  function reset(id = "", messages = []) {
    follow.current = true;
    setChatId(id || crypto.randomUUID());
    saved.current = messages;
    P("Chat");
    L("");
    manage(null);
    G(false);
    setPartial({});
    filterChats("");
    showMap(false);
    requestAnimationFrame(() => input.current?.focus());
    chatConsent.current = "";
    H(messages);
    D({});
    K({});
    M("");
    N("");
    S("0");
    update({
      team: team.filter((x) => !x.id.startsWith("extra")),
      edges: edges.filter((e) => !e.target.startsWith("extra")),
    });
  }
  async function probe(withUsage = true) {
    const id = ++probeID.current;
    if (withUsage) syncUsage(true);
    Z(true);
    let v = await call("probe");
    if (id !== probeID.current) return;
    if (v) I((o) => ({ ...o, ...v }));
    Z(false);
  }

  const [choice, setChoice] = state(0),
    [dismissed, dismiss] = state("");
  const commands = [
    ["/agents", "Open agent map"],
    ["/usage", "See provider usage"],
    ["/status", "Show current team and activity"],
    ["/diff", "Inspect proposed changes"],
    ["/new", "Start a new chat"],
    ["/clear", "Start a new chat"],
    ["/stop", "Stop the active run"],
    ["/settings", "Open settings"],
    ["/help", "List available commands"],
  ];
  const completions = (
    msg.startsWith("@")
      ? team.map((t) => [
          "@" + t.role,
          t.provider + " · " + (t.model || "default"),
        ])
      : commands
  ).filter(
    (x) =>
      msg &&
      msg !== dismissed &&
      x[0].toLowerCase().startsWith(msg.toLowerCase()),
  );
  function choose(v) {
    setChoice(0);
    dismiss("");
    input.current?.focus();
    if (v.startsWith("@")) return M(v + " ");
    M("");
    if (v === "/agents") showMap(true);
    if (v === "/settings") P("Settings");
    if (v === "/usage") P("Usage");
    if (v === "/clear" || v === "/new")
      busy ? E("Stop the run before clearing chat.") : reset();
    if (v === "/stop" && busy) call("stop");
    if (v === "/diff")
      inspect(team.find((t) => stats[t.id]?.diff)?.id || a.id, "Diff");
    if (v === "/help")
      addChat({
        type: "local",
        text: commands.map((row) => row.join("  ")).join("\n"),
      });
    if (v === "/status")
      addChat({
        type: "local",
        text: team
          .map(
            (t) =>
              t.role +
              " · " +
              t.provider +
              " · " +
              (stats[t.id]?.status || "Idle"),
          )
          .join("\n"),
      });
  }
  const directAgent =
    team.find((t) =>
      msg
        .trimStart()
        .toLowerCase()
        .startsWith("@" + t.role.toLowerCase() + " "),
    ) || (!info.root ? team[0] : null);
  const chatScope =
    directAgent && !info.root
      ? JSON.stringify([
          directAgent.id,
          directAgent.provider,
          directAgent.model,
          info.lmBase,
          info.global,
        ])
      : "";
  useEffect(() => {
    if (!inlinePending() && page === "Chat") input.current?.focus();
    function inlinePending() {
      return !!q || !!modal || mapOpen;
    }
  }, [q, modal, mapOpen, page]);
  useEffect(() => {
    document
      .querySelector(".suggestMenu .active")
      ?.scrollIntoView({ block: "nearest" });
  }, [choice]);
  async function send() {
    if (!msg.trim()) return;
    if (msg.startsWith("/") && commands.some((c) => c[0] === msg.trim()))
      return choose(msg.trim());
    if (progress !== null) return E("Wait for the update to finish.");
    follow.current = true;
    if (!busy) {
      if (chatScope && chatConsent.current === chatScope) return start();
      L("Start");
      return;
    }
    addChat({ text: msg, from: "You" });
    call("note", msg);
    M("");
  }
  function start() {
    manage(null);
    update({
      team: team.filter((t) => !t.id.startsWith("extra")),
      edges: edges.filter((e) => !e.target.startsWith("extra")),
    });
    L("");
    chatConsent.current = chatScope;
    began.current = Date.now();
    follow.current = true;
    B(true);
    K({});
    P("Chat");
    addChat({ text: msg, from: "You" });
    call("run", {
      chatRoot: info.root,
      goal: msg.trimStart(),
      team: team.filter((t) => !t.id.startsWith("extra")),
      settings: { ...s, test },
      routes: edges,
      history: chat
        .filter((x) => x.type === "message" || x.from)
        .slice(-6)
        .map((x) => ({
          role: x.from || x.role || team.find((t) => t.id === x.id)?.role,
          summary: x.text.slice(-900),
        })),
    });
    M("");
  }
  function remember(items) {
    let key = scope ? "global" : "local";
    I({ ...info, [key]: items });
    call("memory", { global: scope, items });
  }
  function add() {
    let id = crypto.randomUUID();
    update({
      team: [
        ...team,
        {
          ...initial[3],
          id,
          role: "Worker " + (team.length - 2),
          position: {
            x: (team.length % 3) * 245,
            y: Math.floor(team.length / 3) * 165 + 165,
          },
        },
      ],
      edges: [...edges, { id: "1-" + id, source: "1", target: id }],
    });
    S(id);
    T("Setup");
  }
  let notes = info[scope ? "global" : "local"],
    skill = page === "Skills";
  let list = Object.values(stats) as any[],
    total = list.reduce((n, t) => n + (t.tokens || 0), 0),
    cost = list.reduce((n, t) => n + (t.cost || 0), 0);
  let tests = (
    <label>
      Verification command
      <select value={test} onChange={(e) => J(e.target.value)} disabled={busy}>
        <option value="">No check selected</option>
        {info.tests.map((t) => (
          <option key={t}>{t}</option>
        ))}
      </select>
    </label>
  );
  let routeEdges = flow
    ? [
        ...edges,
        {
          id: flow,
          source: team.find((t) => flow.startsWith(t.id + "-"))?.id,
          target: team.find((t) => flow.endsWith("-" + t.id))?.id,
        },
      ]
    : edges;
  const inline = page === "Chat" && !!(q || modal === "Start");
  const decision = (q || modal) && (
    <div className={inline ? "inlineDecision" : "shade"}>
      <div key={q?.qid || modal} className="dialog">
        {q ? (
          <>
            <small>
              {team.find((t) => t.id === q.id)?.role || "Maestro"} · Input
              needed
            </small>
            <h2>{q.text}</h2>
            <pre>{q.details}</pre>
            {q.choices.includes("Retry") && (
              <div className="box">
                <strong>Choose another model</strong>
                <label>
                  Provider
                  <select
                    value={fallback.provider}
                    onChange={(e) =>
                      setFallback({
                        provider: e.target.value,
                        model: "",
                        effort: "",
                      })
                    }
                  >
                    {providers.map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </label>
                <ModelPicker
                  agent={fallback}
                  info={info}
                  probing={probing}
                  refresh={probe}
                  onChange={(model) => setFallback({ ...fallback, model })}
                />
                <button
                  disabled={
                    providers.indexOf(fallback.provider) >= 3 && !fallback.model
                  }
                  onClick={async () => {
                    await call("switch", {
                      ...fallback,
                      id: q.id,
                      price: 0,
                    });
                    update({
                      team: team.map((t) =>
                        t.id === q.id ? { ...t, ...fallback, price: 0 } : t,
                      ),
                    });
                    call("answer", { id: q.qid, value: "Retry" });
                    Q((old) => old.slice(1));
                  }}
                >
                  Resume with {fallback.provider}
                </button>
              </div>
            )}
            <div className="row wrap">
              {q.choices.map((x, i) => (
                <button
                  key={x}
                  className={i ? "" : "primary"}
                  onClick={() => {
                    call("answer", { id: q.qid, value: x });
                    Q((old) => old.slice(1));
                  }}
                >
                  {x}
                </button>
              ))}
              <button onClick={() => call("stop")}>Stop all</button>
            </div>
          </>
        ) : modal === "Start" ? (
          <>
            <h2>
              {info.root
                ? "Start a " + s.mode.toLowerCase() + " run?"
                : "Send a chat message?"}
            </h2>
            <p>
              {info.root ||
                "No project open. This conversation cannot edit files or run project commands."}
            </p>
            {team.some((t) => t.provider === "LM Studio") && (
              <p>LM Studio server · {info.lmBase}</p>
            )}
            {info.root &&
              s.mode !== "Planning" &&
              team.some((t) => (t.mode || s.mode) === "Autonomous") && (
                <p className="error">
                  Autonomous access is enabled. Project scripts and generated
                  code can run as your Windows user without further prompts.
                  Only continue with trusted projects and tools.
                </p>
              )}
            {info.root ? (
              <>
                <p>
                  Selected project text, file names, recent chat and enabled
                  memories may be sent to{" "}
                  {Array.from(new Set(team.map((t) => t.provider))).join(", ")}.
                  Open only trusted projects without secrets. Providers may
                  retain history or bill usage.
                </p>
                <p>
                  {team
                    .map((t) => t.role + " · " + (t.mode || s.mode))
                    .join(" / ")}
                </p>
              </>
            ) : (
              <p>
                Send messages, recent chat and enabled global memories to{" "}
                {directAgent?.role} on {directAgent?.provider} for this session?
                Provider usage may be billed.
              </p>
            )}
            {info.root && s.mode !== "Planning" && !directAgent && tests}
            {test === "npm run test" && (
              <p>Runs lint and build afterward when defined.</p>
            )}
            <div className="row">
              <button onClick={() => L("")}>Cancel</button>
              <button
                className="primary"
                disabled={
                  !!info.root && !directAgent && !test && s.mode !== "Planning"
                }
                onClick={start}
              >
                {info.root ? "Start run" : "Send message"}
              </button>
            </div>
          </>
        ) : (
          <>
            <h2>
              {modal === "Undo"
                ? "Restore the files in this checkpoint?"
                : "Permanently delete all project checkpoints?"}
            </h2>
            <div className="row">
              <button onClick={() => L("")}>Cancel</button>
              <button
                onClick={async () => {
                  L("");
                  await call(
                    modal === "Undo" ? "rollback" : "clear",
                    info.checkpoints[0].time,
                  );
                  refresh();
                }}
              >
                Confirm
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
  return (
    <div className={"app " + (s.dark ? "dark" : "")}>
      <aside>
        <div className="brand">
          <b>ᗰ</b>Maestro
        </div>
        <button
          disabled={busy}
          title="New chat (Ctrl+N)"
          className="nav newChat"
          onClick={() => reset()}
        >
          <SquarePen />
          New chat
        </button>
        <label className="findChat">
          <Search size={15} />
          <input
            type="search"
            title="Search chats (Ctrl+K)"
            placeholder="Search chats"
            value={search}
            onChange={(e) => filterChats(e.target.value)}
          />
        </label>
        <div className="threads">
          <div className="row">
            <h6>Projects</h6>
            <div className="spacer" />
            <button title="Open project" disabled={busy} onClick={folder}>
              <FolderOpen size={16} />
            </button>
          </div>
          {[...library.projects, ""].map((root) => {
            const matches = library.chats.filter(
              (c) =>
                c.root === root &&
                c.title.toLowerCase().includes(search.toLowerCase()),
            );
            if (search && !matches.length) return null;
            const folded = !search && collapsed[root];
            return (
              <section key={root}>
                <div className="row groupHead">
                  <button
                    aria-label={folded ? "Expand" : "Collapse"}
                    aria-expanded={!folded}
                    onClick={() => collapse({ ...collapsed, [root]: !folded })}
                  >
                    {folded ? <ChevronRight /> : <ChevronDown />}
                  </button>
                  <button
                    title={root || "Start without a project"}
                    disabled={busy}
                    className={
                      "grow " + (info.root === root ? "currentGroup" : "")
                    }
                    onClick={() => openChat(root)}
                  >
                    {root ? <Folder /> : <MessageCircle />}
                    <span className="grow">
                      {root ? root.split("\\").pop() || root : "Chats"}
                    </span>
                  </button>
                  <button
                    title={
                      root
                        ? "New chat in project"
                        : "New chat without a project"
                    }
                    disabled={busy}
                    onClick={() => openChat(root)}
                  >
                    <Plus />
                  </button>
                </div>
                {!folded &&
                  matches.map((c) =>
                    editing?.id === c.id ? (
                      <form
                        key={c.id}
                        className="editChat"
                        onSubmit={(e) => {
                          e.preventDefault();
                          changeChat(!!editing.remove);
                        }}
                      >
                        {editing.remove ? (
                          <small>Delete this chat?</small>
                        ) : (
                          <input
                            autoFocus
                            value={editing.title}
                            maxLength={90}
                            onChange={(e) =>
                              manage({ ...editing, title: e.target.value })
                            }
                          />
                        )}
                        <div className="row">
                          <button
                            type="button"
                            title="Cancel"
                            onClick={() => manage(null)}
                          >
                            <X />
                          </button>
                          <div className="spacer" />
                          {!editing.remove && (
                            <button
                              type="button"
                              title="Delete chat"
                              onClick={() =>
                                manage({ ...editing, remove: true })
                              }
                            >
                              <Trash2 />
                            </button>
                          )}
                          <button
                            disabled={!editing.remove && !editing.title.trim()}
                            title="Confirm"
                          >
                            {editing.remove ? "Delete" : <Check />}
                          </button>
                        </div>
                      </form>
                    ) : (
                      <div
                        key={c.id}
                        className={
                          "row thread " +
                          (chatId === c.id && page === "Chat" ? "active" : "")
                        }
                      >
                        <button
                          title={c.title}
                          className="grow"
                          disabled={busy}
                          onClick={() => openChat(root, c.id)}
                        >
                          <span className="grow">{c.title}</span>
                        </button>
                        <button
                          disabled={busy}
                          title="Rename or delete"
                          onClick={() => manage(c)}
                        >
                          <Ellipsis />
                        </button>
                      </div>
                    ),
                  )}
              </section>
            );
          })}
          {!library.chats.length && (
            <small>New conversations appear here.</small>
          )}
        </div>
        <div className="navGrid">
          {Object.entries(views).map(([name, Icon]) => (
            <button
              key={name}
              className={page === name ? "nav active" : "nav"}
              onClick={() => P(name)}
            >
              <Icon />
              {name}
            </button>
          ))}
        </div>
        <div className="quotaPanel">
          <div className="row">
            <h6>Usage</h6>
            {lastRead && <small style={{ fontSize: 10 }}>{lastRead}</small>}
            <div className="spacer" />
            <button
              title={
                lastRead
                  ? "Refresh · Last checked " + lastRead
                  : "Refresh usage"
              }
              disabled={loadingLimits}
              aria-label="Refresh usage"
              onClick={() => syncUsage(true)}
            >
              <RefreshCw className={loadingLimits ? "spin" : ""} />
            </button>
          </div>
          {providers
            .filter(
              (name, i) =>
                i < 3 ||
                moreProviders ||
                team.some((t) => t.provider === name) ||
                info.keys.includes(name) ||
                totals[name],
            )
            .map((name) => (
              <button
                key={name}
                className="quotaItem"
                onClick={() => P("Usage")}
              >
                <strong>{name}</strong>
                <UsageMeters
                  {...{ name, quotas, totals, limits: cfg.limits || {} }}
                />
              </button>
            ))}
          <button className="showAll" onClick={() => more(!moreProviders)}>
            {moreProviders ? "Show less" : "All providers"}{" "}
            <ChevronDown
              style={{ transform: moreProviders ? "rotate(180deg)" : "" }}
            />
          </button>
        </div>
      </aside>
      <main>
        <header>
          <h2>
            {page === "Chat"
              ? library.chats.find((c) => c.id === chatId)?.title || page
              : page}
          </h2>
          <span className="badge">
            <i className={"dot " + (busy ? "Ready" : "")} />
            {busy ? "Running" : "Standby"}
          </span>
          <div className="spacer" />
          <button className="mapTrigger" onClick={() => showMap(true)}>
            <Network />
            Agent map <small>{team.length}</small>
          </button>
          {version && (
            <button
              className="primary"
              disabled={busy || progress !== null}
              onClick={async () => {
                setProgress(0);
                try {
                  await call("update", version);
                } finally {
                  setProgress(null);
                }
              }}
            >
              <Download />
              {progress === null
                ? "Update " + version
                : progress === 100
                  ? "Verifying…"
                  : "Downloading " + progress + "%"}
            </button>
          )}
          <select
            disabled={busy}
            value={s.mode}
            onChange={(e) => setting({ mode: e.target.value })}
          >
            {modes.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
          {busy && (
            <button
              className="stop"
              disabled={!busy}
              onClick={() => call("stop")}
            >
              <Square size={13} fill="currentColor" />
              Stop all
            </button>
          )}
        </header>
        {err && (
          <button className="error" onClick={() => E("")}>
            {err}
            <X />
          </button>
        )}
        {page === "Chat" ? (
          <section
            className={"chat " + (!chat.length && !inline ? "empty" : "")}
          >
            {chat.length ? (
              <div
                className="feed"
                ref={feed}
                role="log"
                onScroll={(e) => {
                  const f = e.currentTarget;
                  follow.current =
                    f.scrollHeight - f.scrollTop - f.clientHeight < 60;
                }}
              >
                {chat.map((m, i) =>
                  [
                    "tool",
                    "diff",
                    "files",
                    "check",
                    "handoff",
                    "spawn",
                    "done",
                  ].includes(m.type) ? (
                    <Action
                      key={chatId + ":" + i}
                      m={m}
                      inspect={inspect}
                      output={
                        m.key && m.key === stats[m.id]?.command
                          ? stats[m.id].output
                          : ""
                      }
                    />
                  ) : (
                    <div
                      className={
                        "entry " +
                        (m.from === "You" ? "mine" : m.error ? "failed" : "")
                      }
                      key={i}
                    >
                      {m.from !== "You" && (
                        <strong>{m.from || m.role || "Maestro"}</strong>
                      )}
                      {m.from === "You" ? m.text : <Answer text={m.text} />}
                      {typeof m.lesson === "string" && (
                        <button
                          onClick={() => {
                            G(false);
                            N(m.lesson);
                            P("Memory");
                          }}
                        >
                          Save lesson
                        </button>
                      )}
                    </div>
                  ),
                )}
                {Object.entries(pendingText).map(([id, text]) => (
                  <div key={id} className="entry">
                    <strong>{team.find((t) => t.id === id)?.role}</strong>
                    <Answer text={text} />
                  </div>
                ))}
                {modal === "Start" && <div className="entry mine">{msg}</div>}
              </div>
            ) : inline ? (
              <div className="feed">
                <div className="entry mine">{msg}</div>
              </div>
            ) : (
              <div className="welcome">
                <h1>What should we work on?</h1>
              </div>
            )}
            <div className="composerWrap">
              {busy && (
                <ActivityPanel
                  team={team}
                  stats={stats}
                  tasks={tasks}
                  started={began.current}
                  inspect={inspect}
                  stop={() => call("stop")}
                />
              )}
              {decision && inline && decision}
              {!inline && (
                <div className="compose">
                  {!!completions.length && (
                    <div className="suggestMenu">
                      {completions.map(([v, desc], i) => (
                        <button
                          key={i}
                          className={i === choice ? "active" : ""}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => choose(v)}
                        >
                          {v}
                          <span>{desc}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  <textarea
                    aria-label="Message the team"
                    ref={input}
                    autoFocus
                    rows={2}
                    value={msg}
                    onChange={(e) => {
                      M(e.target.value);
                      setChoice(0);
                      dismiss("");
                    }}
                    onKeyDown={(e) => {
                      if (e.nativeEvent.isComposing) return;
                      if (completions.length && !e.shiftKey) {
                        if (e.key === "Escape") {
                          dismiss(msg);
                          return;
                        }
                        if (["ArrowDown", "ArrowUp"].includes(e.key)) {
                          e.preventDefault();
                          setChoice(
                            (choice +
                              (e.key === "ArrowDown" ? 1 : -1) +
                              completions.length) %
                              completions.length,
                          );
                          return;
                        }
                        if (e.key === "Tab" || e.key === "Enter") {
                          e.preventDefault();
                          choose((completions[choice] || completions[0])[0]);
                          return;
                        }
                      }
                      if (e.key === "Escape" && busy) {
                        call("stop");
                        return;
                      }
                      if (e.key === "ArrowUp" && !msg) {
                        M(
                          [...chat].reverse().find((m) => m.from === "You")
                            ?.text || "",
                        );
                        return;
                      }
                      if (
                        !e.nativeEvent.isComposing &&
                        e.key === "Enter" &&
                        !e.shiftKey
                      ) {
                        e.preventDefault();
                        send();
                      }
                    }}
                    placeholder={
                      busy
                        ? "Send guidance for the next step…"
                        : "Message the team or @mention an agent…"
                    }
                  />
                  <div className="composeActions">
                    <button
                      className="choose"
                      disabled={busy}
                      onClick={folder}
                      title={info.root || "Open project"}
                    >
                      <FolderOpen />
                      <span className="grow">
                        {info.root?.split("\\").pop() || "Open project"}
                      </span>
                      <ChevronDown />
                    </button>
                    <label className="mention">
                      <Users /> Mention
                      <select
                        aria-label="Mention an agent"
                        value=""
                        onChange={(e) => {
                          M(
                            "@" +
                              e.target.value +
                              " " +
                              msg.replace(/^@[^ ]+ /, ""),
                          );
                          input.current?.focus();
                        }}
                      >
                        <option value="" disabled>
                          Message an agent
                        </option>
                        {team.map((t) => (
                          <option key={t.id}>{t.role}</option>
                        ))}
                      </select>
                    </label>
                    <div className="spacer" />
                    {!!total && <small>{total.toLocaleString()} tokens</small>}
                    <button
                      className="primary"
                      title="Send message"
                      aria-label="Send message"
                      onClick={send}
                      disabled={!msg.trim()}
                    >
                      <ArrowUp />
                    </button>
                  </div>
                </div>
              )}
              {inline ? null : !chat.length ? (
                <div className="suggestions">
                  {[
                    [ClipboardList, "Plan a feature", "@Planner Help me plan "],
                    [Code2, "Fix a bug", "Help me investigate and fix "],
                    [ShieldCheck, "Add tests", "Add tests for "],
                  ].map(([Icon, label, prompt]: any) => (
                    <button
                      key={label}
                      onClick={() => {
                        M(prompt);
                        input.current?.focus();
                      }}
                    >
                      <Icon />
                      {label}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="runState">
                  {busy
                    ? "Esc to interrupt · Enter to send guidance"
                    : "/ for commands · @ for agents · Shift + Enter for a new line"}
                </div>
              )}
            </div>
          </section>
        ) : (
          <section className="scroll">
            <div className="sheet">
              {page === "Board" && (
                <>
                  <h1>Task board</h1>
                  <p>Assignments move through review before completion.</p>
                  <div className="board">
                    {["Pending", "Active", "Reviewing", "Completed"].map(
                      (stage, i) => (
                        <div key={stage}>
                          <strong>
                            <i
                              className="dot"
                              style={{ background: colors[i] }}
                            />{" "}
                            {stage}
                          </strong>
                          {Object.values(tasks)
                            .filter((x: any) => x.stage === stage)
                            .map((t: any) => (
                              <button
                                className="box"
                                key={t.key}
                                onClick={() => {
                                  S(t.id);
                                  P("Chat");
                                  T("Chat");
                                  showMap(true);
                                }}
                              >
                                {t.text}
                                <small>
                                  {team.find((x) => x.id === t.id)?.role}{" "}
                                  {t.blocked ? "· Blocked" : ""}
                                </small>
                              </button>
                            ))}
                        </div>
                      ),
                    )}
                  </div>
                </>
              )}
              {page === "Usage" && (
                <>
                  <h1>Session usage</h1>
                  <div className="board">
                    {[
                      [total.toLocaleString(), "Reported tokens"],
                      ["$" + cost.toFixed(4), "Estimated value"],
                      [team.length, "Agents"],
                      [Object.keys(tasks).length, "Latest tasks"],
                    ].map(([n, x]) => (
                      <div key={x}>
                        <h2>{n}</h2>
                        <p>{x}</p>
                      </div>
                    ))}
                  </div>
                  <p>
                    Subscription estimates are not invoices. Missing provider
                    data is excluded. Set a blended rate on API agents for cost
                    estimates.
                  </p>
                  {team.map((t, i) => (
                    <div className="box row" key={t.id}>
                      <Avatar i={i} />
                      <strong>{t.role}</strong>
                      {t.provider}
                      <div className="spacer" />
                      {stats[t.id]?.tokens?.toLocaleString() || "—"} tokens ·{" "}
                      {stats[t.id]?.cost
                        ? "$" + stats[t.id].cost.toFixed(4)
                        : "—"}{" "}
                    </div>
                  ))}

                  <h2>Provider usage</h2>
                  <p>
                    Subscription bars show the percentage used. Hover over a bar
                    for its reset time. A dash means the provider did not return
                    a reading.
                  </p>
                  <button
                    disabled={loadingLimits}
                    onClick={() => syncUsage(true)}
                  >
                    <RefreshCw />
                    Refresh {lastRead && " · " + lastRead}
                  </button>
                  {providers.map((name, i) => (
                    <div key={name}>
                      {i === 3 && (
                        <>
                          <h2>API and local usage</h2>
                          <p>
                            These bars count reported tokens in Maestro over the
                            last five hours and seven days. Enter optional token
                            targets to show percentages. Targets do not limit
                            spending or execution.
                          </p>
                        </>
                      )}
                      <div className="box row limitRow">
                        <strong>{name}</strong>
                        <UsageMeters
                          {...{
                            name,
                            quotas,
                            totals,
                            limits: cfg.limits || {},
                          }}
                        />
                        {i >= 3 &&
                          ["five", "week"].map((key, j) => (
                            <label key={key}>
                              {j ? "Weekly" : "5h"} target
                              <input
                                type="number"
                                placeholder="Optional"
                                min={0}
                                value={cfg.limits?.[name]?.[key] || ""}
                                onChange={(e) =>
                                  update({
                                    limits: {
                                      ...cfg.limits,
                                      [name]: {
                                        ...cfg.limits?.[name],
                                        [key]: Math.max(
                                          0,
                                          Math.floor(+e.target.value),
                                        ),
                                      },
                                    },
                                  })
                                }
                              />
                            </label>
                          ))}
                      </div>
                    </div>
                  ))}
                </>
              )}
              {(page === "Memory" || skill) && (
                <>
                  <h1>{skill ? "Reusable skills" : "Saved memories"}</h1>
                  <p>
                    {skill
                      ? "Save a procedure as instructions for future runs."
                      : "Session conversations stay in memory. Save useful lessons and preferences here."}{" "}
                    Enabled items are shared with all selected providers on your
                    next run.
                  </p>
                  <div className="tabs">
                    {["This project", "Global"].map((x, i) => (
                      <button
                        key={x}
                        className={scope === !!i ? "active" : ""}
                        onClick={() => {
                          G(!!i);
                          N("");
                        }}
                      >
                        {x}
                      </button>
                    ))}
                  </div>
                  {!scope && !info.root ? (
                    <button onClick={folder}>Open project</button>
                  ) : (
                    <>
                      <textarea
                        rows={4}
                        value={memory}
                        onChange={(e) => N(e.target.value)}
                        placeholder={
                          skill
                            ? "Write step-by-step guidance…"
                            : "Add a preference or lesson…"
                        }
                      />
                      <button
                        className="primary"
                        disabled={!memory.trim()}
                        onClick={() => {
                          remember([
                            { skill, text: memory, enabled: true },
                            ...notes,
                          ]);
                          N("");
                        }}
                      >
                        <Plus />
                        Save {skill ? "skill" : "memory"}
                      </button>
                      {notes.map(
                        (n, i) =>
                          !!n.skill === skill && (
                            <div className="box" key={i}>
                              <textarea
                                value={n.text}
                                onChange={(e) =>
                                  remember(
                                    notes.map((v, j) =>
                                      i === j
                                        ? { ...v, text: e.target.value }
                                        : v,
                                    ),
                                  )
                                }
                              />
                              <div className="row">
                                <button
                                  onClick={() =>
                                    remember(
                                      notes.map((v, j) =>
                                        i === j
                                          ? { ...v, enabled: !v.enabled }
                                          : v,
                                      ),
                                    )
                                  }
                                >
                                  {n.enabled ? "Enabled" : "Disabled"}
                                </button>
                                <button
                                  onClick={() =>
                                    remember(notes.filter((v, j) => i !== j))
                                  }
                                >
                                  <Trash2 />
                                  Delete
                                </button>
                              </div>
                            </div>
                          ),
                      )}
                    </>
                  )}
                </>
              )}
              {page === "Checkpoints" && (
                <>
                  <h1>Project checkpoints</h1>
                  <p>
                    The latest 10 batches of Maestro file writes are saved
                    locally. Undo works newest first and stops if files changed
                    again. Test side effects are outside these snapshots.
                  </p>
                  {info.checkpoints.map((c, i) => (
                    <div className="box" key={c.time}>
                      <details>
                        <summary>{new Date(c.time).toLocaleString()}</summary>
                        <pre>{c.diff}</pre>
                      </details>
                      {!i && (
                        <button disabled={busy} onClick={() => L("Undo")}>
                          <Undo2 />
                          Undo latest
                        </button>
                      )}
                    </div>
                  ))}
                  {!!info.checkpoints.length && (
                    <button disabled={busy} onClick={() => L("Clear")}>
                      Delete checkpoints
                    </button>
                  )}
                </>
              )}
              {page === "Presets" && (
                <>
                  <h1>Team presets</h1>
                  <p>
                    Save the current roles, models, permissions, layout and run
                    limits.
                  </p>
                  <div className="row">
                    <input
                      value={preset}
                      placeholder="Preset name"
                      onChange={(e) => V(e.target.value)}
                    />
                    <button
                      disabled={!preset.trim() || busy}
                      className="primary"
                      onClick={() => {
                        update({
                          presets: [
                            { name: preset, team, edges, settings: s },
                            ...presets.filter((x) => x.name !== preset),
                          ],
                        });
                        V("");
                      }}
                    >
                      <Save />
                      Save team
                    </button>
                  </div>
                  {[{ name: "Original team", ...defaults }, ...presets].map(
                    (x, i) => (
                      <div key={i} className="box row">
                        <strong>{x.name}</strong>
                        {x.team.length} agents · {x.settings.mode}
                        <div className="spacer" />
                        <button
                          disabled={busy}
                          onClick={() => {
                            update({
                              team: x.team,
                              settings: {
                                ...x.settings,
                                dark: s.dark,
                                chatTheme: true,
                              },
                              edges: x.edges,
                            });
                            S("0");
                            Y(revision + 1);
                            P("Chat");
                          }}
                        >
                          Load
                        </button>
                        {i > 0 && (
                          <button
                            onClick={() =>
                              update({
                                presets: presets.filter((v) => v !== x),
                              })
                            }
                          >
                            <Trash2 />
                          </button>
                        )}
                      </div>
                    ),
                  )}
                </>
              )}
              {page === "Connections" && (
                <>
                  <div className="row">
                    <h1>Connections</h1>
                    <div className="spacer" />
                    <button disabled={probing} onClick={() => probe(true)}>
                      <RefreshCw className={probing ? "spin" : ""} />
                      {probing ? "Checking…" : "Refresh"}
                    </button>
                  </div>
                  <p>
                    Choose models in the agent map. Subscription tools use the
                    account signed in on this computer.
                  </p>
                  {[
                    "Codex",
                    "Claude",
                    "Antigravity",
                    "Git",
                    "GitHub",
                    "Ollama",
                    "LM Studio",
                  ].map((name, i) => {
                    const service = info.services?.[name],
                      live = quotas[name]?.five || quotas[name]?.week;
                    let status = service?.status || "Checking…";
                    if (
                      live &&
                      !["Not installed", "Signed out"].includes(status)
                    )
                      status = "Signed in";
                    const ok = ["Signed in", "Installed", "Connected"].includes(
                      status,
                    );
                    const count = service?.models?.length;
                    const path =
                      name === "LM Studio"
                        ? info.lmBase
                        : name === "Ollama"
                          ? "http://127.0.0.1:11434"
                          : info.bins[name];
                    return (
                      <div key={name}>
                        {[0, 3, 5].includes(i) && (
                          <h6>
                            {i === 0
                              ? "Subscription agents"
                              : i === 3
                                ? "Developer tools"
                                : "Local servers"}
                          </h6>
                        )}
                        <div
                          className="box row connection"
                          data-provider={name}
                        >
                          <Avatar i={i} />
                          <div className="grow">
                            <strong>
                              {name === "GitHub"
                                ? "GitHub CLI (optional)"
                                : name === "Claude"
                                  ? "Claude Code"
                                  : name}
                            </strong>
                            <small title={path}>
                              {count ? count + " models · " : ""}
                              {path || "Not detected"}
                            </small>
                          </div>
                          <span
                            className={
                              "connectionState " + (ok ? "connected" : "")
                            }
                          >
                            <i className="dot" />
                            {status}
                          </span>
                          {name === "LM Studio" && (
                            <button
                              className="configureLM"
                              disabled={busy}
                              onClick={() => server(true)}
                            >
                              Server address
                            </button>
                          )}
                          {status === "Signed out" && (
                            <button onClick={() => call("login", name)}>
                              Sign in
                            </button>
                          )}
                          {status === "Unverified" && (
                            <button onClick={() => probe(true)}>Retry</button>
                          )}
                          {(status === "Not installed" || (i >= 5 && !ok)) && (
                            <button onClick={() => call("open", name)}>
                              Setup <ArrowUpRight />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  {serverOpen && (
                    <ServerDialog
                      base={info.lmBase}
                      close={() => server(false)}
                      saved={(r) => {
                        probeID.current++;
                        Z(false);
                        I((old) => ({
                          ...old,
                          lmBase: r.base,
                          services: { ...old.services, "LM Studio": r.service },
                        }));
                      }}
                    />
                  )}
                  <h2>Optional API keys</h2>
                  <p>
                    Encrypted for this Windows account. API agents may incur
                    separate charges.
                  </p>
                  {providers.slice(5).map((name) => (
                    <div className="box row" key={name}>
                      <div>
                        {name}
                        <small>
                          {info.services?.[name]?.models?.length
                            ? info.services[name].models.length + " models"
                            : info.services?.[name]?.status}
                        </small>
                      </div>
                      <input
                        type="password"
                        className="grow"
                        value={api[name] || ""}
                        onChange={(e) => A({ ...api, [name]: e.target.value })}
                        placeholder={
                          info.keys.includes(name) ? "Key saved" : "Paste key"
                        }
                      />
                      <button
                        onClick={async () => {
                          await call("key", { name, value: api[name] || "" });
                          A({ ...api, [name]: "" });
                          let r = await call("init");
                          I((old) => ({ ...old, keys: r.keys }));
                          probe(false);
                        }}
                        disabled={!api[name] && !info.keys.includes(name)}
                      >
                        {api[name] ? "Save" : "Remove"}
                      </button>
                    </div>
                  ))}
                </>
              )}
              {page === "Settings" && (
                <>
                  <h1>Appearance</h1>
                  <div className="tabs theme">
                    {[true, false].map((dark) => (
                      <button
                        key={String(dark)}
                        aria-pressed={s.dark === dark}
                        className={s.dark === dark ? "active" : ""}
                        onClick={() => setting({ dark })}
                      >
                        {dark ? <Moon /> : <Sun />}
                        {dark ? "Dark" : "Light"}
                      </button>
                    ))}
                  </div>
                  <h2>Run controls</h2>
                  <p>
                    Planning only produces a plan. Manual prompts for every
                    model request and edit batch. Supervised asks before writes
                    and tests. Autonomous allows both without prompting. Only
                    use trusted folders and scripts.
                  </p>
                  <div className="box">
                    <fieldset disabled={busy}>
                      {tests}
                      {[
                        ["extra", "Additional workers", 0, 12],
                        ["minutes", "Timeout in minutes", 1, 1440],
                        ["retries", "Review retries", 0, 10],
                        ["tokens", "Reported token limit", 0, 100000000],
                        ["dollars", "Estimated USD limit", 0, 10000],
                      ].map(([k, title, min, max]: any) => (
                        <label key={k}>
                          {title}
                          <input
                            type="number"
                            min={min}
                            max={max}
                            value={s[k]}
                            onChange={(e) =>
                              setting({
                                [k]: Math.min(
                                  max,
                                  Math.max(min, +e.target.value),
                                ),
                              })
                            }
                          />
                        </label>
                      ))}
                    </fieldset>
                    <p>
                      Zero disables usage limits. Limits are checked between
                      calls using available reports. Concurrent requests and
                      missing reports can exceed them.
                    </p>
                  </div>
                  <p>
                    Maestro {info.version} · Updates download directly from
                    public GitHub Releases. No account required.
                  </p>
                  <div className="row wrap">
                    <button
                      disabled={
                        progress !== null || updateStatus === "Checking…"
                      }
                      onClick={async () => {
                        updateStatusSet("Checking…");
                        if ((await call("checkUpdate")) === undefined)
                          updateStatusSet("Check failed. Try again later.");
                      }}
                    >
                      Check for updates
                    </button>
                    <button onClick={() => call("open", "Releases")}>
                      View releases <ArrowUpRight />
                    </button>
                    <small role="status">{updateStatus}</small>
                  </div>
                </>
              )}
            </div>
          </section>
        )}
      </main>
      {mapOpen && !q && !modal && (
        <AgentMap close={() => showMap(false)}>
          <div className="team">
            <div className="canvas">
              <div className="tools">
                <span>
                  <Network /> Agent map
                </span>
                <div className="spacer" />
                {busy && (
                  <button className="stop" onClick={() => call("stop")}>
                    Stop all
                  </button>
                )}
                <button disabled={busy} onClick={add}>
                  <Plus />
                  Add agent
                </button>
              </div>
              {ready && (
                <Graph
                  key={revision}
                  {...{
                    team,
                    edges: routeEdges,
                    selected: a.id,
                    select: S,
                    stats,
                    update,
                    flow,
                    busy,
                  }}
                />
              )}
            </div>
            <div className="inspector">
              <h6>Agent inspector</h6>
              <div className="row">
                <Avatar i={team.indexOf(a)} />
                <select value={a.id} onChange={(e) => S(e.target.value)}>
                  {team.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.role}
                    </option>
                  ))}
                </select>
              </div>
              <div className="tabs">
                {["Setup", "Chat", "Logs", "Diff"].map((x) => (
                  <button
                    key={x}
                    className={tab === x ? "active" : ""}
                    onClick={() => T(x)}
                  >
                    {x}
                  </button>
                ))}
              </div>
              {tab === "Setup" ? (
                <>
                  <label>
                    Role
                    <input
                      disabled={busy || team.indexOf(a) < 3}
                      value={a.role}
                      onChange={(e) => edit({ role: e.target.value })}
                    />
                  </label>
                  <label>
                    Provider
                    <select
                      value={a.provider}
                      onChange={(e) =>
                        edit({
                          provider: e.target.value,
                          model: "",
                          effort: "",
                          price: 0,
                        })
                      }
                    >
                      {providers.map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  </label>
                  <ModelPicker
                    agent={a}
                    info={info}
                    probing={probing}
                    refresh={probe}
                    onChange={(model) => edit({ model })}
                  />
                  <label>
                    Reasoning effort
                    <select
                      disabled={
                        ![
                          "Codex",
                          "Claude",
                          "Antigravity",
                          "OpenAI API",
                        ].includes(a.provider)
                      }
                      value={a.effort}
                      onChange={(e) => edit({ effort: e.target.value })}
                    >
                      <option value="">Provider default</option>
                      {[
                        "low",
                        "medium",
                        "high",
                        "xhigh",
                        ...(["Claude", "Antigravity"].includes(a.provider)
                          ? ["max"]
                          : []),
                      ].map((x) => (
                        <option value={x} key={x}>
                          {x}
                        </option>
                      ))}
                    </select>
                  </label>
                  {a.provider.endsWith("API") && (
                    <label>
                      Estimated USD per million tokens
                      <input
                        type="number"
                        min={0}
                        value={a.price || 0}
                        onChange={(e) =>
                          edit({ price: Math.max(0, +e.target.value) })
                        }
                      />
                    </label>
                  )}
                  {busy && (
                    <button
                      className="primary"
                      onClick={() => call("switch", a)}
                    >
                      Apply switch now
                    </button>
                  )}
                  <label>
                    Permissions
                    <select
                      disabled={busy}
                      value={a.mode}
                      onChange={(e) => edit({ mode: e.target.value })}
                    >
                      <option value="">Inherit · {s.mode}</option>
                      {modes.map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Role instructions
                    <textarea
                      rows={3}
                      disabled={busy}
                      value={a.instructions}
                      placeholder="Define responsibilities…"
                      onChange={(e) => edit({ instructions: e.target.value })}
                    />
                  </label>
                  <div className="line" />
                  <small>
                    {st.status || "Idle"} · {st.tokens || 0} tokens reported
                  </small>
                  <p>
                    {st.task ||
                      "Drag between node handles to connect agents. Double-click a connection to remove it."}
                  </p>
                  {team.indexOf(a) >= 3 && team.length > 4 && (
                    <button
                      disabled={busy}
                      onClick={() => {
                        update({
                          team: team.filter((x) => x !== a),
                          edges: edges.filter(
                            (e) => e.source !== a.id && e.target !== a.id,
                          ),
                        });
                        S("0");
                      }}
                    >
                      <Trash2 />
                      Remove agent
                    </button>
                  )}
                </>
              ) : (
                <pre>
                  {st[{ Chat: "message", Logs: "log", Diff: "diff" }[tab]] ||
                    "No activity yet."}
                </pre>
              )}
            </div>
          </div>
        </AgentMap>
      )}
      {!inline && decision}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
