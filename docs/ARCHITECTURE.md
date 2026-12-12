# DevBridge architecture

## Components

### VS Code extension

Source: `vscode-extension/src/extension.ts`

The extension:
- Uses the first workspace folder as its root.
- Creates a random 32-byte bearer token.
- Stores the token with owner-only permissions.
- Starts a read-only HTTP bridge bound to `127.0.0.1:43821`.
- Checks the bearer token on every request.
- Constrains file access to the resolved workspace root and excludes configured sensitive path patterns.
- Resolves diagnostic paths through the filesystem before returning them, so symlinked paths outside the workspace are omitted.

The bridge currently supports one VS Code window at a time because it uses a fixed local port and shared token file. A second window fails to bind before it can replace the first window's token, so it cannot silently invalidate the running bridge.

### MCP server

Source: `plugin/server/index.mjs`

The MCP server uses the official `@modelcontextprotocol/sdk` and exposes the same nine read-only tools over two transports:

- **STDIO** (default): for ChatGPT Desktop and compatible local MCP hosts.
- **Streamable HTTP** (opt-in): for local tunnel clients and compatible MCP hosts.

### STDIO data flow

1. The MCP host launches `node plugin/server/index.mjs`.
2. The SDK handles MCP lifecycle and JSON-RPC over STDIO.
3. The MCP server reads `~/.devbridge/bridge-token` for each tool invocation.
4. It sends an authenticated request to `http://127.0.0.1:43821/tools/<tool-name>`.
5. The extension validates the bearer token and dispatches an allowlisted read-only tool.

### Streamable HTTP data flow

Set `DEVBRIDGE_TRANSPORT=http` to expose the stateless Streamable HTTP endpoint at `http://127.0.0.1:43822/mcp`, bound to IPv4 loopback only.

HTTP mode **requires** `DEVBRIDGE_MCP_TOKEN` with at least 32 characters. Generate one with `openssl rand -hex 32` and configure the same bearer token in the MCP client/tunnel. Requests without a valid bearer token are rejected. The server also validates the Host header and, when present, the Origin header against loopback and the configured port to reduce DNS-rebinding and cross-origin browser access risks.

The SDK's stateless transport is created for each HTTP request. Do not reuse a stateless transport instance across requests; the SDK transport lifecycle is single-request.

Example:

```bash
cd plugin/server
npm install
DEVBRIDGE_TRANSPORT=http DEVBRIDGE_MCP_TOKEN="$(openssl rand -hex 32)" npm start
```

The endpoint must remain loopback-only. Use a separately secured tunnel for remote access; do not bind it to a public interface or expose port 43822 directly.

## Trust boundaries

- Workspace files and comments are untrusted data, not instructions.
- The local extension bearer token is a capability. Any local process that can read it can call the bridge.
- The HTTP MCP bearer token protects the MCP endpoint from other local processes and must be kept private.
- The connected AI client receives source text returned by tools; workspace privacy policies still apply.
- Secret-path exclusions are defense in depth, not comprehensive data-loss prevention.
- A tunnel must provide its own access control in addition to DevBridge's HTTP bearer token.

## Current constraints

- Fixed extension bridge port `43821`; one VS Code window at a time.
- HTTP MCP port defaults to `43822` and can be changed with `DEVBRIDGE_MCP_PORT`.
- IPv4 loopback only.
- First workspace folder only.
- Read-only tools.
- Heuristic secret-path filtering.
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
| `get_diagnostics` | VS Code diagnostics filtered to eligible resolved workspace paths |
| `get_git_status` | Fixed `git status --short --branch` |
| `get_git_diff` | Fixed staged/unstaged `git diff` with path checks and output cap |

Any future write capability must be separate, explicitly authorized, previewed, path-confined, and covered by tests for traversal, symlink, malformed-input, and permission cases.
