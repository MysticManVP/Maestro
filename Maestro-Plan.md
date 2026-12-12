# Maestro

Windows desktop implementation plan • Private development • Proposed v1

Maestro lets one person direct a team of coding agents in an existing project. The first release should demonstrate a real change moving from request to tested, reviewed code across three providers. The user keeps their existing editor.

## The first five minutes

1. Setup.exe checks for WebView2, Git, Codex, Claude Code and Antigravity. Offer guided installation from official sources, allow skipping individual providers and recheck after installation.
2. First launch opens each selected provider's own sign-in flow. Show installed, signed in, usable models, available effort levels and billing source separately. Offer optional API connections and local Ollama or LM Studio servers. Never silently switch billing sources.
3. Choose a project folder. Show the current branch, existing changes, detected test commands and which providers may receive project context. Confirm project trust before executing project scripts.
4. Pick a team preset or assign each role a provider, model, effort, instructions and permission override. Set the manager's extra worker limit and the run budget. Save reusable presets without credentials, paths or session history.
5. Enter a goal in team chat. Watch the plan appear as connected tasks. Select an agent to inspect its actions or use @mentions to redirect it.

## Workspace

Use a compact, Apple-inspired light and dark interface with restrained translucency, clear typography, keyboard navigation and reduced motion. Keep important information readable at Windows display scaling.

| Area | Contents |
| --- | --- |
| Top bar | Project, branch, team preset, global mode, run budget, Pause, Stop All, and a top-right Update button only when a verified update is available |
| Left sidebar | Team, Board, Usage, Memory, Skills, Presets, Settings and pending decisions |
| Team canvas | Draggable nodes with role, provider, model, effort, task, status and elapsed time. Zoom, fit, arrange and manually connect agents. Animated labeled edges show delegation, handoffs, review and rework |
| Inspector | Conversation, terminal output, changed files and diffs, tests, usage, permissions, switch model and effort |
| Bottom composer | Team chat, @mentions, attachments and a queue of approvals or takeover decisions |
| Board | Pending, Active, Reviewing and Completed. Waiting and blocked badges show the reason and owner |

Manual connections define allowed routes. Prevent circular task dependencies while permitting bounded review loops. Graph, board and inspector read the same event stream. Display only provider-exposed messages and actions.

## Coordinator and execution

The Windows host owns the task queue, process lifetimes, permissions, budgets and file ownership. The manager model proposes decisions through validated structured messages. Only the host can launch workers or apply a change.

1. The manager interprets the goal. The planner creates tasks with dependencies, acceptance criteria, expected files and test commands.
2. The manager assigns workers, including custom roles. Count every additional worker against the user limit, including replacements still shutting down. Prevent nested agents from bypassing it.
3. Workers can exchange scoped questions and results along allowed routes. Record the sender, recipient, task and relevant evidence. The manager sees progress and blockers.
4. Before editing, snapshot the affected files, including existing user edits and relevant untracked files. Never include credentials in shared context. Reserve file paths, normalize Windows path aliases and recheck file hashes before applying changes.
5. Parallel writes in one checkout require enforceable disjoint scopes. Otherwise queue edits or have the manager choose a Git worktree. Show the reason for isolation. For non-Git folders use file snapshots and serialized writes when necessary.
6. Run relevant tests, build and lint checks. Send the diff, test results and acceptance criteria to the reviewer. Rejection must include actionable feedback and return the task to its owner. Escalate when retries run out. Missing or failed tests block automatic completion.
7. The manager integrates approved changes, resolves routine conflicts and reruns checks on the combined result. For ambiguous conflicts show competing diffs and options to preserve local edits, accept a proposed resolution, reassign or pause. Never discard unrelated user work.
8. Offer per-task rollback with a preview. If later work overlaps, require conflict resolution. Keep recovery snapshots separate from conversational memory and expose their retention and deletion controls.

## Takeover and context

On a quota limit pause the affected task and its dependents. Show “Who should take over?” with available models, effort, billing source, estimated cost when known, wait for reset and cancel. Never choose a paid fallback silently. Unrelated tasks may continue within budget.

For a manual switch, offer Finish current step or Stop and hand off now. Close the old writer and verify the working tree before transferring ownership. Resume a compatible native session where possible. Otherwise send the goal, constraints, completed steps, decisions, changed paths, relevant diff excerpts, failures, test evidence and next action. Preserve task identity and review history.

Keep working memory in RAM per session. Rank context using assigned paths, symbol references, file search, recent diffs and test failures. Deduplicate by content hash, cap each packet and send deltas only when the recipient already has the base. Show packet size and context sources. Compare usage against full-context replay on the same fixture. Provider caches and session IDs remain provider-specific.

Agents may propose durable preferences, project facts, lessons from mistakes and reusable skills. Default to explicit save, project scope and optional global sharing. The inspector supports preview, edit, delete, disable, scope change and provenance. Skills that run commands follow normal permissions. End session clears Maestro's working context and temporary files. Disclose provider-managed history separately.

## Modes and limits

| Mode | Behavior |
| --- | --- |
| Planning | Read and plan only. Block writes and execution of project scripts |
| Manual | Ask before each tool action, showing target, arguments and impact |
| Supervised / Approve for me | Automatically approve routine scoped actions and ask about sensitive ones |
| Autonomous / Full access | Execute within explicitly granted access, worker limits and budgets |

Agents inherit the global mode. Show explicit overrides and require the user to grant broader access. Enforce permissions at tool execution. Disable unsupported combinations or use a constrained host tool interface. Prompt instructions alone cannot enforce a mode.

Stop All cancels queued work, terminates managed process trees, prevents new launches and reports any remote action whose cancellation cannot be confirmed. Track time, retries, tokens and spending by agent and run. Reserve budget before parallel dispatch. Label measured, estimated and unavailable data. Show subscription quota and reset times only when reported. Block runs requiring strict caps if the provider cannot enforce them.

## Proposed architecture

- React, TypeScript and React Flow in WebView2 with a .NET 10 Windows host. Use typed local messages, bundled UI assets and no exposed network listener. This uses the installed Windows toolchain.
- Provider adapters for Codex, Claude Code and Antigravity, optional API credentials and local endpoints. Probe installed versions and capabilities. Use official authentication flows and Windows Credential Manager for optional secrets. Keep credentials out of prompts, logs and presets.
- SQLite for settings, team layouts, presets, explicitly saved memories and skills. Store recovery files separately. Keep session messages and task events transient by default.
- Build a per-user Setup.exe and a signed update manifest. Verify publisher and package before installation. Defer updates during active runs and preserve settings on upgrade.

## Delivery milestones and acceptance tests

| Milestone | Demonstration required |
| --- | --- |
| 1. Provider compatibility | On a disposable project, verify each CLI's sign-in, model and effort controls, streaming, approval handling, resume, cancellation, usage and quota errors. Document unsupported capabilities. Verify a local model without a paid key |
| 2. Vertical slice | One real goal passes from Codex manager to Claude planner to Antigravity worker and back to a separate reviewer. Show live events, passing tests, a rejection and successful revision. Repeat with swapped providers |
| 3. Parallel execution | Two workers complete independent edits. A forced overlap queues or isolates work. Test conflict escalation, rollback with existing edits, worker limits and emergency stop |
| 4. User control | Demonstrate all modes, overrides, presets, custom roles, manual graph connections, board, @mentions, mid-task switch and simulated quota exhaustion with user-selected takeover |
| 5. Memory and usage | Verify session cleanup, project isolation, opt-in global recall, skill permissions, usage labels, budget handling and measured context reduction |
| 6. Windows release | Install on a clean Windows account, complete guided setup, test upgrade and uninstall, reject a tampered update and verify the downloadable installer checksum |

## Release policy

Create vijaypenmetsa2/Maestro as private. Publish initial builds only to private GitHub Releases. Review dependency advisories, secrets, permissions, update integrity, third-party licenses and project-data handling. Record findings and fixes. Select an open-source license before publication. Keep the repository private until the user explicitly authorizes public visibility after reviewing the results.
