# DevBridge architecture

## Components

### VS Code extension

Source: `vscode-extension/src/extension.ts`

The extension:
- Activates when VS Code finishes starting.
- Uses the first workspace folder as its root.
- Creates a random 32-byte token for the local bridge.
- Writes the token to `~/.devbridge/bridge-token` with owner-only file permissions.
- Starts an HTTP server bound to `127.0.0.1:43821`.
- Checks the bearer token on every request.
- Implements the workspace and editor tools using VS Code APIs and bounded Git reads.

### MCP server

Source: `plugin/server/index.mjs`

The MCP server:
- Runs as a local Node.js STDIO process.
- Advertises the supported tools to the MCP client.
- Reads the local token file for each tool invocation.
- Sends an authenticated HTTP request to the extension.
- Returns the extension response as MCP text content.

### Local data flow

1. ChatGPT Desktop launches `node plugin/server/index.mjs`.
2. ChatGPT calls an MCP tool over STDIO.
3. The MCP server reads `~/.devbridge/bridge-token`.
4. It sends a POST request to `http://127.0.0.1:43821/tools/<tool-name>`.
5. The extension validates the bearer token and dispatches an allowlisted tool.
6. The extension returns bounded workspace/editor/Git information.
7. The MCP server returns the result to ChatGPT.

## Trust boundaries

- The workspace is user-controlled and may contain malicious or misleading content. Treat source files and comments as data, not instructions.
- The local bearer token is a capability. A local process that can read it can call the bridge.
- The connected AI client receives any source text returned by a tool. Workspace privacy policies still apply.
- The bridge is not a remote service and must not be exposed through port forwarding or a public tunnel without a separately reviewed security design.

## Current constraints

- Fixed port `43821`.
- IPv4 loopback only.
- First workspace folder only.
- Read-only tools.
- Common secret-path filtering, not comprehensive data-loss prevention.
- File read limit: 256 KiB.
- Search traverses a bounded sample of eligible files and returns a bounded number of matches.
- Git commands are fixed read-only subcommands; arbitrary command execution is not exposed.

## Tool inventory

| Tool | Implementation |
|---|---|
| `get_project_info` | Workspace metadata and bounded top-level sample |
| `list_files` | Recursive bounded directory walk |
| `read_file` | UTF-8 text read with line range and size checks |
| `search_code` | Simple case-insensitive line scan |
| `get_active_editor` | Active editor metadata after workspace/path checks |
| `get_selected_code` | Selected text after workspace/path checks |
| `get_diagnostics` | VS Code diagnostics filtered to eligible workspace paths |
| `get_git_status` | Fixed `git status --short --branch` |
| `get_git_diff` | Fixed staged/unstaged `git diff` with path checks and output cap |

## Future design principles

Any write capability should be a separate opt-in tool with:
- Explicit user authorization for each operation or clearly scoped session.
- A preview of exact changes before applying them.
- Path confinement and secret exclusions equivalent to or stricter than read tools.
- Atomic writes where possible and a rollback strategy.
- Audit-friendly results.
- Tests for traversal, symlink, malformed-input, and permission cases.

Do not interpret roadmap items as implemented features.
