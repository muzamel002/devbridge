# DevBridge

<p align="center">
  <strong>Bring your VS Code workspace into ChatGPT.</strong><br />
  Understand a codebase, trace features, inspect diagnostics, and review Git changes — without handing an AI agent unrestricted terminal or file-write access.
</p>

<p align="center">
  <img alt="VS Code" src="https://img.shields.io/badge/VS_Code-extension-007ACC?logo=visualstudiocode&logoColor=white" />
  <img alt="MCP" src="https://img.shields.io/badge/MCP-STDIO_%2B_Streamable_HTTP-6E56CF" />
  <img alt="License" src="https://img.shields.io/badge/license-MIT-green.svg" />
  <img alt="Status" src="https://img.shields.io/badge/status-early_access-orange" />
</p>

DevBridge is a self-hostable, local integration made of two parts:

1. A **VS Code extension** that exposes a narrow, read-only HTTP bridge on your computer.
2. A **Node.js MCP server** using the official MCP TypeScript SDK. It connects to the extension and exposes workspace tools over STDIO or Streamable HTTP.

The extension bridge and Streamable HTTP MCP endpoint bind to `127.0.0.1` only. DevBridge does not require a DevBridge account or hosted cloud service. It does not edit files, run terminal commands, install packages, or perform Git mutations.

> **Project status:** Early access / experimental. The maintainer has confirmed the local STDIO workflow on Omarchy Linux with VS Code and ChatGPT Desktop. The Streamable HTTP transport has been added in this branch but still needs runtime and client compatibility testing. Review the code before connecting it to sensitive workspaces.

## What can it do?

| Tool | What it gives ChatGPT |
|---|---|
| `get_project_info` | Workspace name, root path, top-level entries, common technology markers, and active file |
| `list_files` | A bounded listing of workspace files and directories |
| `read_file` | A text file or selected line range |
| `search_code` | Case-insensitive text search through eligible source files |
| `get_active_editor` | Active file, language, cursor, and selection metadata |
| `get_selected_code` | The selected text in an eligible workspace file |
| `get_diagnostics` | VS Code errors, warnings, and information messages for eligible workspace files |
| `get_git_status` | Read-only Git status |
| `get_git_diff` | Read-only staged or unstaged diff |

These tools provide context, not guaranteed understanding. ChatGPT should cite paths and distinguish what it read from what it inferred.

## Architecture

```text
ChatGPT / MCP host
       │
       ├── STDIO (default) ───────────────┐
       │                                  │
       └── Streamable HTTP via tunnel ────┤
                                          ▼
                              DevBridge MCP server
                              official TypeScript SDK
                                          │
                                  HTTP + bearer token
                                  127.0.0.1:43821
                                          ▼
                                VS Code extension
                                          │
                                  VS Code APIs + Git
                                          ▼
                                  Active workspace
```

The MCP server reads the extension token from `~/.devbridge/bridge-token`. Both components run locally. The optional Streamable HTTP endpoint listens on `127.0.0.1:43822/mcp`; it is not a public internet service.

## Prerequisites

- VS Code 1.90 or newer.
- Node.js 20 or newer.
- npm.
- A project folder opened in VS Code.
- For the STDIO workflow: ChatGPT Desktop or another local MCP host.
- For ChatGPT Web: an eligible ChatGPT workspace/client that supports custom MCP servers, plus a supported secure tunnel to the local endpoint. Availability is controlled by the ChatGPT plan and workspace settings, not by DevBridge.

## Install the VS Code extension

Clone the repository:

```bash
git clone https://github.com/muzamel002/devbridge.git
cd devbridge/vscode-extension
npm install
npm run compile
npx @vscode/vsce package
code --install-extension devbridge-vscode-0.1.0.vsix
```

Open your project folder in VS Code. In **View → Output**, select **DevBridge**. The extension should report:

```text
DevBridge local bridge listening on 127.0.0.1:43821
```

The extension currently supports one active VS Code window at a time. A second window will report that the local bridge port is already in use; it will not replace the first window's token.

## Connect with ChatGPT Desktop (STDIO)

Install the MCP server dependency:

```bash
cd /absolute/path/to/devbridge/plugin/server
npm install
```

Configure a local STDIO MCP server in your MCP host:

| Field | Value |
|---|---|
| Name | `devbridge` |
| Command | `node` |
| Arguments | `/absolute/path/to/devbridge/plugin/server/index.mjs` |

STDIO is the default transport. No environment variables are required.

## Connect through Streamable HTTP

Install the server dependency:

```bash
cd /absolute/path/to/devbridge/plugin/server
npm install
```

Start the HTTP MCP endpoint:

```bash
DEVBRIDGE_TRANSPORT=http npm start
```

The endpoint is:

```text
http://127.0.0.1:43822/mcp
```

Optional bearer authentication:

```bash
DEVBRIDGE_TRANSPORT=http DEVBRIDGE_MCP_TOKEN='use-a-long-random-secret' npm start
```

When configured, the MCP client must send `Authorization: Bearer <token>`. Keep the endpoint bound to loopback and expose it only through a separately secured tunnel. Do not bind it to `0.0.0.0` or expose port 43822 directly to the internet.

A tunnel does not make ChatGPT Web custom MCP available to every account. Check the current ChatGPT workspace/plan eligibility and supported connection flow before relying on this workflow.

## Security and privacy

- The VS Code bridge binds to `127.0.0.1`.
- The extension generates a random 256-bit bearer token and stores it with owner-only permissions.
- The MCP server authenticates every request to the extension bridge.
- File reads are restricted to the active workspace; symlinks resolving outside it are rejected.
- Common dependency/build folders and common secret-file patterns are excluded.
- Individual file reads and tool responses are bounded.
- Git access is read-only.
- No shell or arbitrary command runner is exposed.

**Important:** Secret filters are defense in depth, not a guarantee that every credential format or sensitive document is recognized. A local process that can read the token can call the bridge. Do not connect DevBridge to a workspace containing information you are not willing to share with the connected AI client. Read [SECURITY.md](SECURITY.md).

## Limitations

- Read-only: no file creation, edits, patches, deletes, or formatting.
- No terminal, shell, task runner, or arbitrary process execution.
- No Git commit, checkout, branch, staging, or push operations.
- One VS Code window at a time (fixed local bridge port).
- The first workspace folder is used in multi-root workspaces.
- File reads are text-only and bounded.
- Search is a bounded text scan, not semantic search.
- Secret and ignored-path filtering is heuristic.
- Streamable HTTP is opt-in and requires a compatible MCP client/tunnel.
- The project has not completed an independent security audit or broad OS/client compatibility matrix.

## Development

```bash
cd vscode-extension
npm install
npm run compile
```

For the MCP server:

```bash
cd plugin/server
npm install
npm start
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md), [CONTRIBUTING.md](CONTRIBUTING.md), and [SECURITY.md](SECURITY.md).

## License

MIT. See [LICENSE](LICENSE).

---

**DevBridge** — Your codebase, in context.
