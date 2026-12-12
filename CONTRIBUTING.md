# Contributing to DevBridge

Thanks for considering a contribution.

## Before opening a pull request

1. Search existing issues and pull requests to avoid duplicate work.
2. For a bug, include the DevBridge version, OS, VS Code version, Node.js version, relevant sanitized logs, and exact reproduction steps.
3. For a feature, explain the user problem and proposed behavior before implementing a large change.
4. For security vulnerabilities, do not open a public issue; follow [SECURITY.md](SECURITY.md).

## Local development

Requirements: Node.js 20+, npm, and VS Code 1.90+.

```bash
git clone https://github.com/muzamel002/devbridge.git
cd devbridge/vscode-extension
npm install
npm run compile
```

Package and install a local build:

```bash
npx @vscode/vsce package
code --install-extension devbridge-vscode-0.1.0.vsix
```

Reload VS Code after reinstalling. Inspect **View → Output → DevBridge** for startup messages.

## Pull request expectations

- Keep changes focused and explain why they are needed.
- Preserve the default read-only behavior unless a separately reviewed design explicitly changes it.
- Never add secrets, real user workspace files, tokens, personal paths, or machine-specific configuration.
- Add or update tests when practical; do not claim tests passed unless you ran them.
- Document new tools, permissions, data flows, limits, and failure modes.
- Consider Linux, macOS, and Windows behavior.
- Keep TypeScript strict and avoid adding dependencies without a clear reason.

## Commit messages

Use clear, imperative messages, for example:

- `fix: restrict editor context to workspace files`
- `docs: explain local MCP setup`
- `feat: add configurable ignored paths`

By contributing, you agree that your contributions are provided under the repository's MIT license.
