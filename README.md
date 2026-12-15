# Maestro

A Windows desktop workspace for a team of coding agents. Assign roles across Codex, Claude Code and Antigravity, review file proposals and follow progress on a live team map.

[Download Maestro for Windows x64](https://github.com/vijaypenmetsa2/Maestro/releases/latest/download/Maestro-Windows-x64.exe) · [Release notes and checksums](https://github.com/vijaypenmetsa2/Maestro/releases/latest) · [Implementation plan](Maestro-Plan.md)

![Maestro chat](team.png)

Chat opens in black by default. Use **Agent map** in the top bar to view the team and inspect an agent. Close it with Escape, the × button or a click outside. The run and your unsent draft stay in place. Switch between light and dark in **Settings → Appearance**.

![Agent map popup](map.png)

**Use trusted projects only.** Project scripts run with your Windows account permissions. Review [Security and privacy](SECURITY.md) before sharing project context.

## Updating

On version 0.1.4 or earlier without GitHub CLI, install 0.1.5 or later once using the download link above. Maestro checks for new releases at startup and every six hours. Use **Settings → Check for updates** to check immediately. When **Update** appears in the top bar, finish active work and save anything you need from the current session. The button downloads and verifies the installer, opens Windows setup and exits Maestro. Complete the installer to finish upgrading.

## Chat

Ask a question without a project to chat with the manager. Maestro asks before sharing the first message with a provider for the session. Open a project to work on files. Chat gives you one answer per request. Live tools, approval prompts and subagent counts remain visible. Expand the tool count or **Work details** for individual reports, handoffs, proposed diffs and verification results. When workers return findings without edits, the manager receives short excerpts to write one reply. Expand the activity row to see who is working or waiting. Select a row to inspect logs. All eight providers request streaming. The chat renders visible reply text as it arrives, with tool rows for file selection, edits, Git and checks. Expand a running check to watch output. Some servers buffer replies or omit usage. Internal reasoning is not displayed.

Type `/` for commands or `@` for agents. Use arrows to select a suggestion, Tab or Enter to accept it, Shift+Enter for a line break and Escape in the composer to interrupt a run. Use `/agents`, `/diff`, `/status`, `/usage`, `/settings`, `/stop`, `/clear` or `/help`.

## Research and files

Every role can use the same tools to list, search and read eligible project files, search Bing and read public HTTPS pages. Web tools also work in chats without a folder. Change web access in Settings. Browse results through the tool details and open matching citations from replies. The reader does not run website JavaScript, authenticate to sites, or read PDFs. Project reads exclude linked, hidden, ignored (in Git), credential-like and binary files. Reads are paged up to 4 MB. Edit proposals still use complete files up to 100 KB. Models can request up to eight batches of four tools per turn. Additional requests consume model usage.

## Start a session

1. Download `Maestro-Windows-x64.exe`. The installer is unsigned. Verify its SHA-256 checksum against the release notes before running it.
2. In **Connections**, install any missing tools and sign in with the provider's own CLI. Refresh tools after installation. Windows may require restarting Maestro to see PATH changes. GitHub CLI is optional. Update checks and downloads use public HTTPS without sign-in.
3. Open a trusted project. Open **Agent map** and choose a provider and reasoning effort on each node. Choose a model from the provider dropdown or use Provider default for CLI agents. Click the refresh icon beside the model to rediscover installed models. Effort support varies by model. Ollama uses port 11434. In **Connections → LM Studio → Server address**, paste a trusted HTTP or HTTPS URL, test it and choose **Save and connect**. This address is used for discovery and completions. Only servers that accept requests without an API key are supported for this connection. Direct API providers require their own keys. Model availability reflects what each service reports and an entry in the catalog does not guarantee chat compatibility.
4. Use **Plan** in the header to work without edits. Sending a message starts the run immediately. Choose a verification command in **Settings**. Install the project's own runtime and dependencies first. Selecting npm test also runs existing lint and build scripts. The manager assigns work to connected workers. Add an agent and customize its role for specialized work.
5. Inspect context, proposed diffs, tests and the reviewer decision. Use **Checkpoints** to undo the newest batch if needed. Rejected or failed work may remain on disk. A failed isolated run may retain a worktree whose path is in the manager logs.
6. Use **New chat** (Ctrl+N) for a fresh context in the current project. Use the + beside Chats to work without a folder. Find saved titles with Ctrl+K and use the chat menu to rename or delete. History is encrypted locally and reopened only when you select that chat. Save useful lessons as project memory or global preferences. Skills are reusable text instructions. Team presets include roles and permissions.

Start a message with `@Planner ` or another role name for a direct reply without file changes. During execution, guidance is picked up on subsequent turns. Apply switch now restarts an active provider request with its handoff packet. Failed requests allow retry, takeover or stop. Drag between handles to share summaries along a connection. Double-click a link to remove it. Core planning and review stages are fixed.

## Usage and limitations

- Use trusted repositories and CLI configurations. Maestro runs providers in temporary directories and applies structured text proposals in the host. Native CLI policies, account settings, session history and hooks are independent. The default **Approve for me** allows project edits and public web reads. It asks before unrestricted scripts or external worktrees. **Ask for approval** also prompts for web requests, sharing selected files and applying changes. **Full access** allows unrestricted project scripts without prompts. Agent-specific permissions can restrict the team setting further. Agent download requests require confirmation and open in your browser.
- Project paths, selected text, previous summaries, verification status and enabled memory can reach selected providers. Heuristic filtering cannot guarantee secret removal. Avoid projects containing sensitive data. Native tool accounts control their own charges. Chat history, API keys, settings, saved memory and the last ten checkpoint batches use Electron safeStorage and local SQLite.
- Session context is bounded and uses ranked files, task summaries and diffs. There is no shared provider cache. The first version supports small text edits and additions. It skips hidden, sensitive, linked, binary and large files. It does not support file deletion proposals. Scope the request narrowly. Large diffs block completion. Tests can have side effects outside the checkpoint.
- Workers draft in parallel. Maestro combines their changes, checks for external modifications and writes centrally. A manager can request a shared isolated worktree for a clean Git checkout. Review ambiguous merges and keep separate backups.
- Token and dollar thresholds use available reports between calls. They are approximate and can be exceeded. The sidebar displays five-hour and weekly percentages used from Codex account limits, Claude Code /usage and Antigravity usage. The next reset appears in local time beside each provider. Hover over a bar for that window. Rolling counts show when tokens start expiring. Quota checks run on launch, on focus, after provider usage events and run completion, every minute while visible, every 30 seconds during runs, and on manual refresh. Automatic checks are spaced at least ten seconds apart. Each bar updates when its provider responds. Provider reporting can lag. Missing readings show a dash. Click **All providers** to expand API and local connections. These use rolling reported token counts in Maestro, with optional personal targets under **Usage**. Only provider, token count and timestamp are kept for the rolling counters, encrypted locally and pruned on the next read after seven days. API rates are user-entered estimates. Stop all ends managed local work, but cannot recall requests already processed remotely.
- The updater checks the public GitHub release and validates both the installer size and SHA-256 digest. This does not provide publisher signing. Clean-machine installation and installer completion still require verification.

## Development

Use Windows x64 with Node.js 24 and npm. Run `npm ci`, then `npm start`. The host uses Electron, SQLite, React, React Flow and TypeScript. Build with `npm run pack`. The Windows installer is placed in dist.

- `npm test` exercises the coordinator, permissions, rework, file validation and failure handling without network calls.
- `npm run typecheck` checks the renderer.
- `npm run smoke` opens all desktop views in an isolated hidden window.
- `node integration.js` is an optional live test using all three configured CLI accounts. It consumes provider usage and changes a synthetic text fixture in a temporary folder.

The plan includes features beyond the current release. See [Security and privacy](SECURITY.md) before running code. Source code is MIT licensed. Third-party tools retain their own terms.
