const { sensitive } = require("./privacy");
const fs = require("node:fs"),
  path = require("node:path"),
  { createTwoFilesPatch } = require("diff"),
  { bins, exec } = require("./providers");
const blocked =
  /^(?:\.|node_modules$|dist$|vendor$|target$|build$|out$|bin$|obj$|__pycache__|coverage$|(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$))|(?:secret|credential|password|private[-_]key|api[-_]key|id_rsa|id_ed25519|access[-_]token|service[-_]account|kubeconfig)|\.(?:env|pem|key|pfx|p12|exe|dll|bat|cmd|lnk|com|msi|sys|cer|der|kdbx|sqlite|db|ico|png|jpe?g|pdf|gif|zip|woff2?|mp[34]|lock)$/i;
function locate(root, name) {
  if (typeof name !== "string" || name.length > 230)
    throw Error("Invalid project path");
  if (
    fs.lstatSync(root).isSymbolicLink() ||
    path.resolve(root).toLowerCase() !==
      fs.realpathSync.native(root).toLowerCase()
  )
    throw Error("Project root changed");
  let f = root;
  for (let part of name.split("/")) {
    if (
      !part ||
      part.trim() !== part ||
      blocked.test(part) ||
      /[<>:"\\|?*~\x00-\x1f]|[.]$/.test(part)
    )
      throw Error("Restricted project path: " + name);
    f = path.join(f, part);
    let stat = fs.lstatSync(f, { throwIfNoEntry: false });
    if (
      stat &&
      (stat.isSymbolicLink() ||
        (stat.isFile() && stat.nlink > 1) ||
        (!stat.isDirectory() && !stat.isFile()))
    )
      throw Error("Linked or special file: " + name);
  }
  return f;
}
function read(root, name, limit = 100000) {
  let file = locate(root, name);
  if (!fs.existsSync(file)) return null;
  if (fs.statSync(file).size > limit) throw Error("File too large: " + name);
  let text = fs.readFileSync(file, "utf8");
  if (
    sensitive(text) ||
    /[\u0000\ufffd]|-----BEGIN .*PRIVATE KEY|(?:sk-|ghp_|github_pat_)[A-Za-z0-9_-]{20,}|(?:token|password|secret|api[_-]?key)\s*[:=]\s*['"]?[A-Za-z0-9_./+-]{12}/i.test(
      text,
    )
  )
    throw Error("Sensitive or non-text file: " + name);
  return text;
}
async function catalog(root, signal, limit = 2500) {
  let names = [];
  if (bins.Git && fs.existsSync(path.join(root, ".git"))) {
    let raw = await exec(
      bins.Git,
      ["ls-files", "-co", "--exclude-standard", "-z"],
      root,
      signal,
    );
    names = raw.split("\0").filter((n) => {
      try {
        return !!locate(root, n);
      } catch {
        return false;
      }
    });
  } else {
    function walk(dir) {
      for (let e of fs.readdirSync(path.join(root, dir), {
        withFileTypes: true,
      })) {
        if (names.length >= limit) break;
        let n = dir + e.name;
        try {
          locate(root, n);
        } catch {
          continue;
        }
        if (e.isDirectory()) walk(n + "/");
        else if (e.isFile()) names.push(n);
      }
    }
    walk("");
  }
  return [...new Set(names)].slice(0, limit);
}
function context(root, names, goal, wanted = []) {
  let words = goal
    .toLowerCase()
    .split(/\W+/)
    .filter((x) => x.length > 2);
  function score(n) {
    return (
      (wanted.includes(n) ? 100 : 0) +
      words.reduce((s, w) => s + Number(n.toLowerCase().includes(w)) * 4, 0) +
      Number(/readme|package.json/i.test(n))
    );
  }
  let files = {},
    left = 28000;
  for (let n of [...names].sort((a, b) => score(b) - score(a)).slice(0, 40)) {
    if (Object.keys(files).length >= 10) break;
    try {
      let t = read(root, n);
      if (t !== null && t.length <= left) {
        files[n] = t;
        left -= t.length;
      }
    } catch {}
  }
  return files;
}
function proposal(root, base, edits) {
  if (!Array.isArray(edits) || edits.length > 20)
    throw Error("Expected at most 20 file proposals");
  let used = new Set();
  return edits
    .map(({ path: n, content: after }) => {
      locate(root, n);
      if (
        used.has(n.toLowerCase()) ||
        typeof after !== "string" ||
        sensitive(after) ||
        Buffer.byteLength(after) > 100000 ||
        after.includes("\0")
      )
        throw Error("Invalid file proposal");
      used.add(n.toLowerCase());
      let before = Object.hasOwn(base, n) ? base[n] : null;
      if (before === null && read(root, n) !== null)
        throw Error("File outside supplied context: " + n);
      return { name: n, before, after };
    })
    .filter((c) => c.before !== c.after);
}
function diff(changes) {
  return changes
    .map((c) => createTwoFilesPatch(c.name, c.name, c.before || "", c.after))
    .join("\n");
}
function verify(root, changes) {
  for (let c of changes) {
    if (
      c.after !== null &&
      (typeof c.after !== "string" ||
        Buffer.byteLength(c.after) > 100000 ||
        sensitive(c.after) ||
        /[\u0000\ufffd]/.test(c.after))
    )
      throw Error("Unsafe or oversized change: " + c.name);
    if (read(root, c.name) !== c.before)
      throw Error("Changed since snapshot: " + c.name);
  }
}
function apply(root, changes) {
  verify(root, changes);
  let done = [];
  try {
    for (let c of changes) {
      let f = locate(root, c.name);
      if (c.after === null) fs.unlinkSync(f);
      else {
        fs.mkdirSync(path.dirname(f), { recursive: true });
        fs.writeFileSync(f, c.after, { flag: c.before === null ? "wx" : "w" });
      }
      done.push(c);
    }
  } catch (e) {
    for (let c of done.reverse()) {
      let f = locate(root, c.name);
      if (c.before === null) fs.unlinkSync(f);
      else fs.writeFileSync(f, c.before);
    }
    throw e;
  }
}
function testOptions(root) {
  let options = [];
  const add = (label, file, ...args) => {
    if (file) options.push({ label, file, args });
  };
  try {
    const scripts = JSON.parse(read(root, "package.json")).scripts;
    if (bins.Node && scripts)
      for (let s of ["test", "lint", "build"])
        if (scripts[s])
          add(
            "npm run " + s,
            bins.Node,
            path.join(
              path.dirname(bins.Node),
              "node_modules/npm/bin/npm-cli.js",
            ),
            "run",
            s,
          );
  } catch {}
  if (
    fs.existsSync(path.join(root, "tests")) ||
    fs.existsSync(path.join(root, "pyproject.toml"))
  )
    add("python -m pytest", bins.Python, "-m", "pytest");
  if (fs.readdirSync(root).some((n) => /\.(slnx?|csproj)$/.test(n)))
    add("dotnet test", bins.Dotnet, "test");
  add("node --test", bins.Node, "--test");
  add("python -m unittest discover", bins.Python, "-m", "unittest", "discover");
  return options;
}
module.exports = {
  locate,
  read,
  catalog,
  context,
  proposal,
  diff,
  verify,
  apply,
  testOptions,
};
