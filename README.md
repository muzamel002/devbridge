# DevBridge

<p align="center">
  <strong>Bring your VS Code workspace into ChatGPT Desktop.</strong><br />
  Understand a codebase, trace features, inspect diagnostics, and review Git changes — without handing an AI agent unrestricted terminal or file-write access.
</p>

<p align="center">
  <img alt="VS Code" src="https://img.shields.io/badge/VS_Code-extension-007ACC?logo=visualstudiocode&logoColor=white" />
  <img alt="MCP" src="https://img.shields.io/badge/MCP-local_STDIO-6E56CF" />
  <img alt="License" src="https://img.shields.io/badge/license-MIT-green.svg" />
  <img alt="Status" src="https://img.shields.io/badge/status-early_access-orange" />
</p>

DevBridge is a small, local integration made of two parts:

1. A **VS Code extension** that exposes a narrow, read-only HTTP bridge on your own computer.
2. A **Node.js MCP server** that ChatGPT Desktop launches over standard input/output (STDIO) and uses to call the extension.

The bridge listens only on `127.0.0.1` and requires a random bearer token. DevBridge v0.1.x does not edit files, run terminal commands, install packages, or perform Git mutations.

> **Project status:** Early access / experimental. The maintainer has confirmed a working local connection on Omarchy Linux with VS Code and ChatGPT Desktop. The project has not yet completed a broad OS/client compatibility test matrix or an independent security audit. Review the code before connecting it to sensitive workspaces.

## What can it do?

| Tool | What it gives ChatGPT |
|---|---|
| `get_project_info` | Workspace name, root path, top-level entries, common technology markers, and active file |
| `list_files` | A bounded listing of workspace files and directories |
| `read_file` | A text file or selected line range |
| `search_code` | Case-insensitive text search through eligible source files |
| `get_active_editor` | Active file, language, cursor, and selection metadata |
| `get_selected_code` | The selected text in an eligible workspace file |
| `get_diagnostics` | VS Code errors, warnings, and information messages for workspace files |
| `get_git_status` | Read-only `git status --short --branch` |
| `get_git_diff` | Read-only staged or unstaged diff |

These tools provide context, not guaranteed understanding. ChatGPT should cite paths and distinguish what it read from what it inferred.

## How it works

```text
┌───────────────────────┐
│      ChatGPT          │
│    Desktop / Codex    │
└──────────┬────────────┘
           │ MCP over STDIO
           ▼
┌───────────────────────┐
│  DevBridge MCP server │
│  Node.js process      │
└──────────┬────────────┘
           │ HTTP + bearer token
           │ 127.0.0.1:43821
           ▼
┌───────────────────────┐
│ DevBridge VS Code     │
│ extension             │
└──────────┬────────────┘
           │ VS Code APIs + bounded Git reads
           ▼
┌───────────────────────┐
│ Active workspace      │
└───────────────────────┘
```

The MCP server reads the token from `~/.devbridge/bridge-token`. The extension creates/rotates this token when it starts. Both processes run locally; the bridge is not exposed as a public internet service.

## Quick start (0 to working connection)

### 1. Prerequisites

- VS Code 1.90 or newer.
- Node.js 20 or newer (Node 22 LTS is a good choice).
- npm.
- ChatGPT Desktop with local MCP / STDIO server support.
- A project folder opened in VS Code.

Check versions:

```bash
node --version
npm --version
code --version
```

### 2. Download the project

Clone the repository:

```bash
git clone https://github.com/muzamel002/devbridge.git
cd devbridge
```

Or download the ZIP from the GitHub repository and extract it.

### 3. Build and install the VS Code extension

```bash
cd vscode-extension
npm install
npm run compile
npx @vscode/vsce package
```

This creates `devbridge-vscode-0.1.0.vsix`.

Install it:

```bash
code --install-extension devbridge-vscode-0.1.0.vsix
```

Alternatively, in VS Code open the Command Palette (`Ctrl+Shift+P`), choose **Extensions: Install from VSIX...**, and select the generated file.

> If `vsce` asks about missing repository metadata or a license, check that you downloaded a complete release containing the current `package.json` and `LICENSE`. Do not ignore unexpected packaging warnings without understanding them.

### 4. Open your codebase in VS Code

Open the project you want ChatGPT to inspect. DevBridge uses the first workspace folder in a multi-root workspace.

Open **View → Output**, then select **DevBridge** from the Output channel dropdown. You should see:

```text
DevBridge local bridge listening on 127.0.0.1:43821
```

The extension starts automatically after activation. You can also use the Command Palette:
- **DevBridge: Start local bridge**
- **DevBridge: Show bridge status**

### 5. Connect ChatGPT Desktop

In ChatGPT Desktop, open **Settings → MCP Servers** (the exact label can vary by app version) and add a local **STDIO** server:

| Field | Value |
|---|---|
| Name | `devbridge` |
| Command | `node` |
| Arguments | `/absolute/path/to/devbridge/plugin/server/index.mjs` |
| Environment variables | None required |

For example, if you cloned the repository into `~/Developer/devbridge`, use:

```text
/home/YOUR_LINUX_USERNAME/Developer/devbridge/plugin/server/index.mjs
```

Use the real absolute path for your machine; do not copy the example username literally. Save the server and restart/reconnect it if the app asks.

The repository also includes `plugin/mcp.json` for plugin hosts that support importing the local plugin package. For a manual desktop STDIO connection, the command and argument above are the direct configuration.

### 6. Confirm the connection

In a ChatGPT Desktop Codex conversation, use `/mcp` if supported by your current client to inspect connected servers and tools. Approve the DevBridge tool request when prompted.

Try:

> Use DevBridge to inspect my currently open project. Explain its folder structure, technologies, main architectural layers, and likely entry points. Read files as needed, distinguish confirmed facts from assumptions, and do not modify anything.

## Troubleshooting

See **[Troubleshooting guide](docs/TROUBLESHOOTING.md)** for symptoms, diagnostic commands, and fixes.

Quick checks on Linux:

```bash
# Is the local bridge listening?
ss -ltnp | grep 43821 || echo "DevBridge is not listening"

# Does the MCP token exist?
ls -l ~/.devbridge/bridge-token

# Is the extension installed?
code --list-extensions --show-versions | grep devbridge
```

Common fixes:
- Reload VS Code using **Developer: Reload Window**.
- Select **DevBridge** (not Extension Host) in the Output panel.
- Confirm the project folder is open.
- Ensure the MCP server argument points to the real `plugin/server/index.mjs`.
- Ensure Node.js is available to the ChatGPT Desktop process (`which node`).
- Restart the MCP connection after the extension rotates its token.

## Security model and privacy

DevBridge is designed to keep the bridge local and narrow:

- Binds the HTTP server to `127.0.0.1`, not `0.0.0.0`.
- Generates a random 256-bit bearer token at extension startup.
- Stores the token under the user's home directory with restrictive permissions.
- Checks the token on every HTTP tool request.
- Restricts file reads to the active workspace and rejects symlinks that resolve outside it.
- Blocks common dependency/build folders and common secret-file patterns.
- Limits individual file reads and tool response sizes.
- Exposes read-only Git status and diff operations.
- Does not expose a shell or arbitrary command runner.

**Important:** A local bridge is not a security boundary against malware or a compromised local account. Anyone or any process that can read the user's token may be able to call the local bridge. Never commit the token, share it, paste it into a chat, or place it in a public issue.

Secret-file filters are defense in depth, not a guarantee that every credential format or sensitive document is recognized. Do not connect DevBridge to a workspace containing information you are not willing to make available to the connected AI client. Review the exclusions and code for your own environment.

Read [SECURITY.md](SECURITY.md) before using DevBridge with private or production repositories.

## Limitations in v0.1.x

- Read-only: no file creation, edits, patches, deletes, or formatting.
- No terminal, shell, task runner, or arbitrary process execution.
- No Git commit, checkout, branch, staging, or push operations.
- One active VS Code workspace folder is used (the first folder in a multi-root workspace).
- File reads are text-only and bounded; binary files and large files are not supported.
- Search is a simple case-insensitive text scan, not semantic or language-server search.
- Search and directory listing are bounded and may return partial results.
- Secret and ignored-path filtering is heuristic; it cannot identify every sensitive file.
- The local STDIO workflow requires ChatGPT Desktop / a compatible local MCP host. It does not make the local workspace available to ChatGPT Web or mobile automatically.
- The extension and MCP server must run on the same computer and user account.
- No independent third-party security audit or broad compatibility matrix has been completed.

## Development

```bash
cd vscode-extension
npm install
npm run compile
```

Watch TypeScript while developing:

```bash
npm run watch
```

Install the locally built extension:

```bash
npx @vscode/vsce package
code --install-extension devbridge-vscode-0.1.0.vsix
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for contribution guidelines and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for implementation details.

## Roadmap

- Automated tests for path confinement, secret filtering, and protocol behavior.
- More robust ignore handling and configurable exclusions.
- Better support for multi-root workspaces.
- Optional, explicit user-approved file patching with preview and rollback.
- Improved search and large-repository performance.
- Compatibility and security testing across Linux, macOS, and Windows.
- Explore authenticated remote MCP support separately from the local-only architecture.

Roadmap items are proposals, not promises or existing features.

## Contributing

Issues and pull requests are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) and [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).

## License

MIT. See [LICENSE](LICENSE).

---

**DevBridge** — Your codebase, in context.
