# Changelog

All notable changes to DevBridge are documented here.

## 0.1.0 — Initial public preparation

- Initial VS Code extension and local STDIO MCP server.
- Read-only project overview, file listing, file reading, text search, editor context, diagnostics, Git status, and Git diff.
- Loopback-only bridge with a random bearer token.
- Workspace path confinement and bounded reads.
- Public documentation, MIT license, contribution guidelines, and security policy prepared.
- Hardened editor-context tools so files outside the workspace or excluded by path rules are not returned.
- Restricted diagnostics to eligible files inside the active workspace.
- Explicitly set token-file permissions to owner read/write.
