# Security and privacy

Use the latest release. Versions through 0.1.3 are superseded private previews. Their test processes inherited more environment variables and their reviewer requests could include project test output.

## Trust boundaries

- Open only trusted projects with trusted CLI installations. Worktrees separate edits, not execution privileges. A project script, agent CLI or configured hook runs under your Windows account and can access files and the network. For unfamiliar code, use an isolated, disposable environment without personal accounts or credentials.
- Sending starts work immediately. Approve for me allows project edits and public web reads, and asks before running unrestricted project scripts. Full access can run those scripts automatically. Ask for approval also confirms web requests, sharing selected files and applying changes. These controls govern Maestro actions. Provider processes and approved scripts run with your account rights and may download files or write outside the project. Use Plan to prevent project edits.
- Searches go to Bing and page requests go to public HTTPS sites. Model-generated queries and URLs can reveal private information. Set Web access to Ask or Off when handling sensitive projects. Web results may contain misleading instructions. Agent download links require approval and open in your browser. Source URLs and tool labels can remain in saved chats.
- Selected providers can receive project paths, file contents, task instructions, review diffs, prior summaries and enabled memories. Sensitive text detection is best effort. Use a project copy without secrets, private records or production data. Keep unsaved drafts and chat free of credentials.
- The host limits inherited environment variables. Project test logs stay local. The coordinator sends the verification command label and pass or fail status. Providers and CLI history have separate retention policies. Maestro checks account usage, model catalogs and releases automatically.
- Use a trusted LM Studio URL. HTTP transmits content in clear text. Prefer loopback or HTTPS. Recheck the endpoint before sharing code.
- Saved chats (including messages, diffs and tool labels), project lists, API keys, settings, saved memories, usage counters and checkpoints use local SQLite storage with Electron safeStorage. Encryption at rest does not defend against software running as your Windows user. Use the conversation menu to delete a chat. Starting a new chat does not erase prior conversations, saved memories, keys or recovery checkpoints.

## Downloads

The Windows installer is unsigned. Download from the repository release page and compare the SHA-256 value with the release checksum. A checksum from the same source cannot independently establish publisher identity. Keep backups of important projects.

## Reporting

Use GitHub's private vulnerability reporting option under Security when available. Otherwise contact the maintainer privately via their GitHub profile. Avoid posting sensitive details in public issues. Include the affected release, a brief description of impact and sanitized reproduction information.
