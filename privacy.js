// Pass only settings needed by the Windows tools. This is not a sandbox.
const allowed = new Set([
  "SYSTEMROOT",
  "SYSTEMDRIVE",
  "COMSPEC",
  "WINDIR",
  "PATH",
  "PATHEXT",
  "TEMP",
  "TMP",
  "HOMEDRIVE",
  "HOMEPATH",
  "USERPROFILE",
  "HOME",
  "APPDATA",
  "LOCALAPPDATA",
  "PROGRAMDATA",
  "PROGRAMFILES",
  "PROGRAMFILES(X86)",
  "PROGRAMW6432",
  "COMMONPROGRAMFILES",
  "COMMONPROGRAMFILES(X86)",
  "PROCESSOR_ARCHITECTURE",
  "NUMBER_OF_PROCESSORS",
  "LANG",
  "LC_ALL",
  "TZ",
  "DOTNET_ROOT",
  "JAVA_HOME",
  "VIRTUAL_ENV",
]);
function toolEnv(kind, source = process.env) {
  const extra = new Set(
    kind === "github"
      ? ["GH_TOKEN", "GITHUB_TOKEN", "GH_CONFIG_DIR"]
      : kind === "agent"
        ? ["CODEX_HOME", "CLAUDE_CONFIG_DIR"]
        : [],
  );
  return Object.fromEntries(
    Object.entries(source).filter(
      ([k]) => allowed.has(k.toUpperCase()) || extra.has(k.toUpperCase()),
    ),
  );
}
const credential =
  /-----BEGIN [^\r\n]*PRIVATE KEY|(?:sk-|gh[oprsu]_|github_pat_|xox[baprs]-|AIza|AKIA|ASIA)[a-z0-9_-]{16,}|(?:bearer\s+)[a-z0-9._~+/-]{10,}|(?:password|passwd|token|secret|api[_-]?key|authorization|connectionstring)["']?\s*[:=]\s*["']?[^\s"',;]{8,}|[a-z][a-z0-9+.-]*:\/\/[^/\s:@]+:[^/\s@]+@/i;
function sensitive(text) {
  return credential.test(text);
}
function safeLog(text) {
  const value = String(text);
  if (sensitive(value)) return "[Sensitive output withheld]";
  return value.replace(/[a-z]:[\\/]+users[\\/]+[^\\/\r\n]+/gi, "<home>");
}
module.exports = { toolEnv, sensitive, safeLog };
