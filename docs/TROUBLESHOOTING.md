# Troubleshooting DevBridge

This guide starts with the symptom and gives the shortest checks first.

## 1. DevBridge does not appear in the VS Code Output dropdown

1. Confirm the extension is installed:

   ```bash
   code --list-extensions --show-versions | grep devbridge
   ```

2. In VS Code run **Developer: Reload Window** from the Command Palette.
3. Open **View → Output** and open the dropdown on the right. Select **DevBridge**, not **Extension Host**.
4. If it is still missing, open **Developer: Show Logs... → Extension Host** and search for `devbridge`.
5. If you see an activation error, copy the relevant lines (remove personal paths or secrets) when reporting the issue.

## 2. Output says “Bridge startup failed”

Check whether another process already uses the port:

```bash
ss -ltnp | grep 43821
```

DevBridge currently uses fixed port `43821`. If another application owns it, close that application and reload VS Code. Configurable ports are not implemented yet.

Also check that a workspace folder is open. DevBridge needs an active workspace to serve project tools.

## 3. Output says the bridge is listening, but ChatGPT says the token is missing

Check:

```bash
ls -la ~/.devbridge
ls -l ~/.devbridge/bridge-token
```

The extension writes `~/.devbridge/bridge-token` when it starts. If the file is missing:
1. Confirm the extension is active and the DevBridge Output channel reports that the bridge is listening.
2. Run **Developer: Reload Window**.
3. Restart/reconnect the DevBridge MCP server in ChatGPT Desktop.

The token rotates when the extension starts. Restarting VS Code without reconnecting the MCP process can leave the MCP process with a stale or missing token only if it was already started and the token was subsequently rotated. Restart the MCP server after reloading the extension.

Do not paste the token into ChatGPT, issues, screenshots, or logs.

## 4. ChatGPT cannot start the MCP server

Check Node:

```bash
which node
node --version
```

Use the absolute path to the Node executable if the desktop app does not inherit your shell PATH. Find it with `which node`.

Check the MCP server path:

```bash
test -f ~/Developer/devbridge/plugin/server/index.mjs && echo "MCP server file exists"
```

In the MCP server settings:
- Type: STDIO
- Command: `node` (or the absolute path from `which node`)
- Argument: the absolute path to `plugin/server/index.mjs`
- Environment variables: none required by the current implementation

Do not put quotes around the path inside the argument field unless the app's UI explicitly requires shell-style parsing; STDIO launchers usually accept command and argument fields separately.

## 5. MCP server starts, but tools are unavailable

1. Confirm the VS Code bridge is listening:

   ```bash
   ss -ltnp | grep 43821
   ```

2. Confirm `~/.devbridge/bridge-token` exists.
3. Confirm the MCP server is running under the same Linux user account as VS Code.
4. Reconnect the MCP server after reloading the extension.
5. Check the ChatGPT app's MCP server status and approve tool calls when prompted.

## 6. “No VS Code workspace is open”

Open a folder using **File → Open Folder...**. DevBridge uses the first folder in the workspace. It does not yet provide a workspace picker or full multi-root support.

## 7. A file does not appear in search or listing

This may be expected:
- Dependency/build folders such as `node_modules`, `vendor`, `.next`, `dist`, and `build` are excluded.
- Common secret files such as `.env`, private-key files, and credential files are blocked.
- Listing, search, and read operations have result-size limits.
- Binary files and files larger than 256 KiB are not returned by `read_file`.

If a safe project file is incorrectly excluded, open an issue with the sanitized relative path and the DevBridge version. Do not attach secret contents.

## 8. Git status or diff is empty

- Confirm the opened workspace is a Git repository.
- Run `git status --short --branch` yourself in the project terminal.
- `get_git_diff` reports staged or unstaged tracked-file diffs; untracked file contents are not included by `git diff` unless staged.
- Files filtered by DevBridge security rules are omitted.

## 9. Linux / Omarchy notes

The local architecture uses Node.js, VS Code, loopback HTTP, and STDIO MCP. It has been exercised by the maintainer on Omarchy Linux, but this is not a guarantee for every desktop packaging or environment. If `node` works in a terminal but not when launched by ChatGPT Desktop, configure the absolute Node executable path.

## 10. Still stuck?

Open a GitHub issue and include:
- DevBridge version.
- Linux distribution / macOS / Windows version.
- VS Code version and Node version.
- Which step failed.
- Exact sanitized error text.
- Relevant DevBridge Output lines.

Never include bridge tokens, `.env` values, credentials, private keys, customer data, or confidential source code.
