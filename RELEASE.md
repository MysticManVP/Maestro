Maestro 0.1.4 · Windows x64 preview

Use this release in place of earlier private builds.

- Restricts inherited environment variables for agents and project commands.
- Keeps raw verification logs local and checks outgoing requests for likely credentials.
- Rechecks supervised file sharing on retries and provider changes.
- Restricts packaged application contents, verifies the application archive on startup and tightens desktop message handling.

Use only trusted projects and providers. Project commands can access your files and network with your Windows account permissions. This preview is unsigned. Compare the installer SHA-256 with SHA256SUMS.txt. See SECURITY.md for limitations.
