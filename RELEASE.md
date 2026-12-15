**[Download Maestro 0.1.4 for Windows x64](https://github.com/vijaypenmetsa2/Maestro/releases/download/v0.1.4/Maestro-Windows-x64.exe)** · [SHA256SUMS.txt](https://github.com/vijaypenmetsa2/Maestro/releases/download/v0.1.4/SHA256SUMS.txt)

Maestro 0.1.4 is the first public release. Coordinate Codex, Claude Code, Antigravity and local models in a shared chat. Open the agent map to assign roles, select models and follow handoffs.

## Security and privacy changes

- Restricts inherited environment variables for agents and project commands.
- Keeps raw verification logs local and checks outgoing requests for likely credentials.
- Rechecks supervised file sharing on retries and provider changes.
- Restricts packaged application contents, verifies the application archive on startup and tightens desktop message handling.

## Installation

The installer is unsigned. Run `Get-FileHash .\Maestro-Windows-x64.exe -Algorithm SHA256` in PowerShell from the download folder and compare the result with the digest below before installing.

`d4764eb9b36e580bef8d77865b9244a489706bef02bf5122d3e1a735ac5eef9a`

Open **Connections** to check your providers. Use only trusted projects and tools. Project commands can access your files and network with your Windows account permissions. See [Security and privacy](https://github.com/vijaypenmetsa2/Maestro/blob/v0.1.4/SECURITY.md) for details.
