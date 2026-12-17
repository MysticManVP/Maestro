// Only display a leading summary string. Keep edits and private provider events out of chat.
function summaryPrefix(source) {
  const prefix = source.match(
    /^\s*(?:\x60\x60\x60(?:json)?\s*)?\{\s*"summary"\s*:\s*"/,
  );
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
const { spawn } = require("node:child_process");
const { createInterface } = require("node:readline");
const { safeLog } = require("./privacy");

// Only consume visible assistant text. Never render reasoning, arguments or raw provider events.
function streamEvents(partial, tool) {
  let value = "",
    last = "",
    calls = new Map();
  function text(delta) {
    if (typeof delta !== "string" || value.length > 50000) return;
    value += delta;
    const next = summaryPrefix(value);
    if (next && next !== last) {
      last = next;
      partial(next);
    }
  }
  function start(key, name) {
    if (!name || calls.has(key)) return;
    const label = safeLog(name).slice(0, 100);
    calls.set(key, label);
    tool(label, "running", key);
  }
  function end(key, status = "done") {
    if (!calls.has(key)) return;
    tool(calls.get(key), status, key);
    calls.delete(key);
  }
  function event(e) {
    const u = e.step_update;
    if (u) {
      if (u.text_delta && !/think|reason|tool/i.test(u.step_type))
        text(u.text_delta);
      if (u.tool_name || u.tool_call?.name)
        start(u.step_index, u.tool_name || u.tool_call.name);
      if (/done|complete|finish|error|failed/i.test(u.state))
        end(u.step_index, /error|fail/i.test(u.state) ? "failed" : "done");
    }
    if (e.event === "tool_call") start(e.tool_call?.id, e.tool_call?.name);
    if (e.event === "tool_result")
      end(e.tool_result?.id, e.tool_result?.is_error ? "failed" : "done");
    if (e.type === "stream_event") return event(e.event);
    if (
      e.type === "content_block_start" &&
      e.content_block?.type === "tool_use"
    )
      start(e.content_block.id, e.content_block.name);
    if (e.type === "content_block_delta" && e.delta?.type === "text_delta")
      text(e.delta.text);
    if (Array.isArray(e.message?.content))
      for (const block of e.message.content) {
        if (block.type === "tool_use") start(block.id, block.name);
        if (block.type === "tool_result")
          end(block.tool_use_id, block.is_error ? "failed" : "done");
      }
    const item = e.params?.item;
    if (e.method === "item/agentMessage/delta") text(e.params.delta);
    if (e.method === "item/started" && item)
      start(
        item.id,
        {
          commandExecution: "Shell",
          fileChange: "Edit",
          webSearch: "Web search",
          mcpToolCall: item.tool,
          dynamicToolCall: item.tool,
        }[item.type],
      );
    if (e.method === "item/completed" && item)
      end(item.id, item.status === "failed" ? "failed" : "done");
  }
  return {
    event,
    text,
    close() {
      for (const k of calls.keys()) end(k, "ended");
    },
  };
}
async function readResponse(response, stream) {
  let body = "",
    tokens = 0,
    input = 0,
    output = 0,
    size = 0;
  function accept(e) {
    if (e.error || e.type === "error") throw Error("Provider stream failed");
    const choice = e.choices?.[0],
      u = e.usage || e.message?.usage;
    if (u) {
      tokens = u.total_tokens ?? tokens;
      input = u.input_tokens ?? u.prompt_tokens ?? input;
      output = u.output_tokens ?? u.completion_tokens ?? output;
    }
    const delta =
      choice?.delta?.content ??
      choice?.message?.content ??
      (e.delta?.type === "text_delta" ? e.delta.text : null) ??
      e.content?.find?.((c) => c.type === "text")?.text;
    if (typeof delta === "string") {
      body += delta;
      stream.text(delta);
    }
  }
  if (response.headers.get("content-type")?.includes("application/json"))
    accept(await response.json());
  else {
    let buffer = "",
      data = [];
    function line(l) {
      if (l.startsWith("data:")) data.push(l.slice(5).trimStart());
      else if (!l.trim() && data.length) {
        const s = data.join("\n");
        data = [];
        if (s.trim() !== "[DONE]") accept(JSON.parse(s));
      } else if (l.startsWith("{")) accept(JSON.parse(l));
    }
    const decoder = new TextDecoder();
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > 8e6) throw Error("Output limit exceeded");
      const lines = (buffer + decoder.decode(chunk, { stream: true })).split(
        "\n",
      );
      buffer = lines.pop();
      for (const l of lines) line(l.trimEnd());
    }
    line((buffer + decoder.decode()).trimEnd());
    line("");
  }
  return { body, tokens: tokens || input + output, cost: 0 };
}

function codex(file, cwd, env, a, prompt, signal, stream) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const child = spawn(
      file,
      [
        "app-server",
        "--stdio",
        "-c",
        "features.shell_tool=false",
        "-c",
        "features.hooks=false",
        "-c",
        'web_search="disabled"',
      ],
      { cwd, env, windowsHide: true, stdio: ["pipe", "pipe", "ignore"] },
    );
    let body = "",
      tokens = 0,
      size = 0,
      finished = false,
      threadId;
    function finish(error) {
      if (finished) return;
      finished = true;
      signal.removeEventListener("abort", abort);
      child.stdin.end();
      const timer = setTimeout(() => child.kill(), 1500);
      timer.unref();
      if (error) reject(error);
      else resolve({ body, tokens, cost: 0 });
    }
    function abort() {
      finish(Error("Interrupted"));
      child.kill();
    }
    signal.addEventListener("abort", abort, { once: true });
    child.on("error", finish);
    child.stdin.on("error", finish);
    child.on("close", () =>
      finish(Error("Codex stream closed. Check your CLI version and sign-in.")),
    );
    const send = (id, method, params) =>
      child.stdin.write(JSON.stringify({ id, method, params }) + "\n");
    createInterface({ input: child.stdout }).on("line", (l) => {
      if (finished) return;
      size += l.length;
      if (size > 16e6) return finish(Error("Output limit exceeded"));
      try {
        const e = JSON.parse(l);
        if (e.method && e.id != null) {
          child.stdin.write(
            JSON.stringify({
              id: e.id,
              error: { code: -32601, message: "Unsupported request" },
            }) + "\n",
          );
          return;
        }
        if (e.error) throw Error(safeLog(e.error.message));
        if (e.id === 1) {
          send(undefined, "initialized", {});
          send(2, "thread/start", {
            cwd,
            ephemeral: true,
            approvalPolicy: "never",
            sandbox: "read-only",
            model: a.model?.trim() || undefined,
            config: {
              mcp_servers: {},
              experimental_use_freeform_apply_patch: false,
            },
            developerInstructions:
              "Do not invoke native tools. Use the Maestro JSON request protocol in the prompt to gather evidence.",
          });
        }
        if (e.id === 2) {
          threadId = e.result.thread.id;
          send(3, "turn/start", {
            threadId,
            input: [{ type: "text", text: prompt, text_elements: [] }],
            effort: a.effort || undefined,
          });
        }
        if (!threadId || e.params?.threadId !== threadId) return;
        stream.event(e);
        if (e.method === "thread/tokenUsage/updated")
          tokens = e.params.tokenUsage.total.totalTokens;
        if (
          e.method === "item/completed" &&
          e.params.item.type === "agentMessage"
        )
          body = e.params.item.text;
        if (e.method === "turn/completed") {
          const t = e.params.turn;
          if (t.status !== "completed")
            throw Error(safeLog(t.error?.message || "Codex turn failed"));
          finish();
        }
      } catch (err) {
        finish(err);
      }
    });
    send(1, "initialize", {
      clientInfo: { name: "maestro", title: "Maestro", version: "0.1.9" },
      capabilities: { experimentalApi: true },
    });
  });
}
module.exports = { summaryPrefix, streamEvents, readResponse, codex };
