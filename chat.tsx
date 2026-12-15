import { useEffect, useState } from "react";
import {
  Check,
  Copy,
  ChevronRight,
  SquareTerminal,
  FileCode2,
  GitBranch,
  LoaderCircle,
  AlertCircle,
  CornerDownRight,
  Square,
} from "lucide-react";

function Code({ text, lang = "" }) {
  const [copied, copy] = useState(false);
  return (
    <div className="codeBox">
      <div className="row">
        <span>{lang || "Code"}</span>
        <span className="spacer" />
        <button
          onClick={async () => {
            await navigator.clipboard.writeText(text);
            copy(true);
            setTimeout(() => copy(false), 1800);
          }}
        >
          {copied ? <Check /> : <Copy />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre>
        {lang === "diff"
          ? text.split("\n").map((line, i) => (
              <span
                key={i}
                className={
                  line.startsWith("+")
                    ? "plus"
                    : line.startsWith("-")
                      ? "minus"
                      : ""
                }
              >
                {line + "\n"}
              </span>
            ))
          : text}
      </pre>
    </div>
  );
}

export function Answer({ text, sources = [] }) {
  function linked(line) {
    return line
      .split(/(\[[^\]\n]{1,180}\]\(https:\/\/[^\s)]+\)|https:\/\/[^\s<>]+)/g)
      .map((part, i) => {
        if (i % 2 === 0) return part;
        const match = part.match(/^\[(.+)\]\((https:.+)\)$/);
        const url = match?.[2] || part.replace(/[.,;)]+$/, "");
        if (!sources.includes(url)) return part;
        return (
          <button
            key={i}
            className="sourceLink"
            title={url}
            onClick={() => (window as any).maestro.call("source", url)}
          >
            {match?.[1] || url} ↗
          </button>
        );
      });
  }
  // Render a small Markdown subset as text. Never execute provider HTML or load external images.
  const fence = String.fromCharCode(96).repeat(3);
  return (
    <div className="prose">
      {String(text)
        .split(fence)
        .map((s, i) => {
          if (i % 2) {
            let n = s.indexOf("\n");
            return (
              <Code
                key={i}
                lang={n < 0 ? "" : s.slice(0, n)}
                text={s.slice(n + 1).trimEnd()}
              />
            );
          }
          return (
            <span key={i}>
              {s.split("\n").map((l, j) => {
                const heading = /^#{1,5} /.test(l);
                return (
                  <span className={heading ? "heading" : "paragraph"} key={j}>
                    {l
                      .replace(/^#{1,5} /, "")
                      .replace(/^[-*] /, "• ")
                      .split(/(\*\*[^*]+\*\*|`[^`]+`)/g)
                      .map((part, k) =>
                        k % 2 ? (
                          part.startsWith("*") ? (
                            <b key={k}>{part.slice(2, -2)}</b>
                          ) : (
                            <code key={k}>{part.slice(1, -1)}</code>
                          )
                        ) : (
                          linked(part)
                        ),
                      )}
                    {"\n"}
                  </span>
                );
              })}
            </span>
          );
        })}
    </div>
  );
}

export function Action({ m, inspect, output }) {
  if (m.type === "diff") {
    const lines = m.text.split("\n"),
      added = lines.filter(
        (l) => l.startsWith("+") && !l.startsWith("+++"),
      ).length,
      deleted = lines.filter(
        (l) => l.startsWith("-") && !l.startsWith("---"),
      ).length;
    return (
      <details className="action changes">
        <summary>
          <ChevronRight />
          <FileCode2 />
          {m.role} proposed changes <span className="plus">+{added}</span>
          <span className="minus">−{deleted}</span>
        </summary>
        <Code lang="diff" text={m.text} />
      </details>
    );
  }
  if (m.type === "files")
    return (
      <details className="action changes">
        <summary>
          <ChevronRight />
          <Check />
          {m.text} {m.files.length} file{m.files.length !== 1 ? "s" : ""}
        </summary>
        <pre>{m.files.join("\n")}</pre>
      </details>
    );
  if (m.type === "tool")
    return (
      <details
        className={
          "action changes toolRow " + (m.status === "failed" ? "failed" : "")
        }
      >
        <summary>
          {m.status === "running" ? (
            <LoaderCircle className="spin" />
          ) : m.status === "failed" ? (
            <AlertCircle />
          ) : m.status === "done" ? (
            <Check className="plus" />
          ) : (
            <SquareTerminal />
          )}
          <b>{m.text}</b>
          <code className="grow">{m.detail?.split("\n")[0]}</code>
          <small>
            {m.status === "running" ? "Running" : m.role + " · " + m.status}
          </small>
          <ChevronRight />
        </summary>
        <pre>
          {m.detail}
          {output ? "\n" + output : ""}
        </pre>
        {m.sources?.map((url) => (
          <button
            className="sourceLink"
            title={url}
            key={url}
            onClick={() => (window as any).maestro.call("source", url)}
          >
            {url} ↗
          </button>
        ))}
      </details>
    );
  if (m.type === "check")
    return (
      <button className="action" onClick={() => inspect(m.id, "Logs")}>
        {m.passed ? (
          <Check className="plus" />
        ) : (
          <AlertCircle className="minus" />
        )}
        <code>{m.command}</code> · {m.text}
        <ChevronRight />
      </button>
    );
  if (m.type === "spawn" || m.type === "handoff")
    return (
      <div className="action">
        <CornerDownRight />
        {m.role} → {m.toRole || m.agent?.role} · {m.text}
      </div>
    );
  if (m.type === "done")
    return (
      <div className={"action result " + (m.error ? "failed" : "")}>
        {m.error ? <AlertCircle /> : <Check />}
        {m.text} · {duration(m.elapsed)}
      </div>
    );
  return null;
}
function duration(ms) {
  const sec = Math.max(0, Math.floor(ms / 1000));
  return (sec >= 60 ? Math.floor(sec / 60) + "m " : "") + (sec % 60) + "s";
}

export function ActivityPanel({ team, stats, tasks, started, inspect, stop }) {
  const [open, toggle] = useState(false),
    [now, tick] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const active = team.filter((t) => stats[t.id]?.status === "Working");
  const workers = active.filter((t) => t.id !== team[0].id);
  const testing = team.find((t) => stats[t.id]?.status === "Testing");
  const waiting = team.filter((t) => stats[t.id]?.status === "Waiting");
  const rows = team.filter((t) =>
    ["Working", "Testing", "Waiting"].includes(stats[t.id]?.status),
  );
  const title = workers.length
    ? workers.length +
      " subagent" +
      (workers.length === 1 ? "" : "s") +
      " working"
    : testing
      ? "Running " + stats[testing.id].activity
      : active.length
        ? stats[active[0].id].activity
        : waiting.length
          ? "Waiting for approval"
          : "Coordinating";
  const jobs = Object.values(tasks) as any[];
  return (
    <div className="livePanel">
      <div className="row">
        <button
          className="liveTitle"
          aria-expanded={open}
          onClick={() => toggle(!open)}
        >
          <LoaderCircle className="spin" />
          <b aria-live="polite">{title}</b>
          <ChevronRight className={open ? "rotated" : ""} />
        </button>
        <span>{duration(now - started)}</span>
        {!!jobs.length && (
          <span>
            {jobs.filter((j) => j.stage === "Completed").length}/{jobs.length}{" "}
            tasks done
          </span>
        )}
        <div className="spacer" />
        <button onClick={stop} title="Stop all agents">
          <Square />
          Stop
        </button>
      </div>
      {!open && workers.length === 1 && (
        <button className="current" onClick={() => toggle(true)}>
          {stats[workers[0].id].activity}
        </button>
      )}
      {open && (
        <div className="workRows">
          {rows.map((t) => {
            const x = stats[t.id];
            return (
              <button key={t.id} onClick={() => inspect(t.id, "Logs")}>
                <i className={"dot " + x.status} />
                <b>{t.role}</b>
                <span className="grow">{x.activity}</span>
                {x.provider || t.provider}
                <small>{duration(now - x.since)}</small>
                <ChevronRight />
              </button>
            );
          })}
          {jobs
            .filter((j) => j.stage !== "Active")
            .map((j) => (
              <div key={j.key} className="job">
                <GitBranch size={14} />
                <span className="grow">{j.text}</span>
                {j.stage}
              </div>
            ))}
          {testing && (
            <pre>
              <SquareTerminal size={14} />{" "}
              {(stats[testing.id].log || "")
                .trim()
                .split("\n")
                .slice(-4)
                .join("\n")}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}

function Details({ items, live, stats, inspect, lesson }) {
  const [open, toggle] = useState(false);
  const tools = items.filter((m) => m.type === "tool");
  const running = tools.filter((m) => m.status === "running");
  const files = new Set(
    items.filter((m) => m.type === "files").flatMap((m) => m.files || []),
  );
  const tests = items.filter((m) => m.type === "check").at(-1);
  const label = [
    tools.length
      ? tools.length + " tool " + (tools.length === 1 ? "call" : "calls")
      : "Work details",
    files.size
      ? files.size + " " + (files.size === 1 ? "file" : "files") + " changed"
      : "",
    tests?.text,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <div className="workLog">
      <button
        className="workToggle"
        aria-expanded={open}
        onClick={() => toggle(!open)}
      >
        <ChevronRight className={open ? "rotated" : ""} size={14} />
        {label}
      </button>
      {(open ? items : running).map((m, i) => {
        const key = m.key || i;
        if (["message", "partial", "route"].includes(m.type))
          return (
            <div key={key} className="report">
              <strong>{m.role}</strong>
              <Answer text={m.text} />
              {!!m.lesson && typeof m.lesson === "string" && (
                <button onClick={() => lesson(m.lesson)}>Save lesson</button>
              )}
            </div>
          );
        return (
          <Action
            key={key}
            m={m}
            inspect={inspect}
            output={
              m.key && m.key === stats[m.id]?.command ? stats[m.id].output : ""
            }
          />
        );
      })}
      {!open && live && !running.length && tools.length > 0 && (
        <div className="lastTool">
          {tools.at(-1).text} · {tools.at(-1).detail?.split("\n")[0]}
        </div>
      )}
    </div>
  );
}
export function Conversation({ rows, pending, stats, inspect, busy, lesson }) {
  const internal = pending.filter((m) => !m.reply);
  const visible = pending.filter((m) => m.reply);
  const content = rows.slice();
  const sources = rows.flatMap(
    (r) => r.items?.flatMap((t) => t.sources || []) || [],
  );
  if (internal.length) {
    const last = content.at(-1);
    if (last?.type === "work")
      content[content.length - 1] = {
        ...last,
        items: [...last.items, ...internal],
      };
    else content.push({ type: "work", items: internal });
  }
  return (
    <>
      {[...content, ...visible].map((m, i) => {
        if (m.type === "work")
          return (
            <Details
              key={i}
              items={m.items}
              live={busy && i === content.length - 1 && !visible.length}
              stats={stats}
              inspect={inspect}
              lesson={lesson}
            />
          );
        if (m.type === "done")
          return (
            <div key={i} className="entry failed">
              {m.text}
            </div>
          );
        if (m.from === "You")
          return (
            <div key={i} className="entry mine">
              {m.text}
            </div>
          );
        return (
          <div key={i} className="entry assistantReply">
            <Answer text={m.text} sources={sources} />
            {!!m.lesson && typeof m.lesson === "string" && (
              <details className="replyOptions">
                <summary aria-label="Reply options">•••</summary>
                <button onClick={() => lesson(m.lesson)}>Save lesson</button>
              </details>
            )}
          </div>
        );
      })}
    </>
  );
}
