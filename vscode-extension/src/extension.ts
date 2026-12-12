import * as vscode from 'vscode';
import * as http from 'node:http';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import * as os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const PORT = 43821;
const MAX_FILE_BYTES = 256 * 1024;
const BLOCKED = /(^|\/)(\.git|node_modules|\.next|dist|build|coverage|\.venv|venv|vendor|\.idea|\.vscode-test)(\/|$)|(^|\/)(\.env(?:\..*)?|\.npmrc|\.pypirc|\.netrc|.*\.(pem|key|p12|pfx)|id_rsa|id_ed25519|credentials?(\.json)?|secrets?\.(json|ya?ml))$/i;
let server: http.Server | undefined;
let token = '';
let output: vscode.OutputChannel;

function workspaceRoot(): string {
  const folder = vscode.workspace.workspaceFolders?.[0];
  if (!folder) throw new Error('No VS Code workspace is open. Open a project folder first.');
  return folder.uri.fsPath;
}

async function safePath(relative: string): Promise<string> {
  if (typeof relative !== 'string' || !relative || relative.includes('\0') || path.isAbsolute(relative)) {
    throw new Error('A valid workspace-relative path is required.');
  }
  const root = path.resolve(workspaceRoot());
  const target = path.resolve(root, relative);
  if (target !== root && !target.startsWith(root + path.sep)) throw new Error('Path escapes the active workspace.');
  const rel = path.relative(root, target).split(path.sep).join('/');
  if (BLOCKED.test(rel)) throw new Error('This path is excluded by DevBridge security rules.');
  const realRoot = await fs.realpath(root);
  const realTarget = await fs.realpath(target);
  if (realTarget !== realRoot && !realTarget.startsWith(realRoot + path.sep)) throw new Error('Symlink resolves outside the active workspace.');
  const realRel = path.relative(realRoot, realTarget).split(path.sep).join('/');
  if (BLOCKED.test(realRel)) throw new Error('This target is excluded by DevBridge security rules.');
  return realTarget;
}

async function walk(dir: string, max: number, out: string[] = []): Promise<string[]> {
  if (out.length >= max) return out;
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (out.length >= max) break;
    const full = path.join(dir, entry.name);
    const rel = path.relative(workspaceRoot(), full).split(path.sep).join('/');
    if (BLOCKED.test(rel)) continue;
    if (entry.isDirectory()) { out.push(rel + '/'); await walk(full, max, out); }
    else if (entry.isFile()) out.push(rel);
  }
  return out;
}

async function git(args: string[]): Promise<string> {
  const { stdout } = await execFileAsync('git', args, { cwd: workspaceRoot(), timeout: 8000, maxBuffer: 1024 * 1024 });
  return stdout;
}

async function handleTool(name: string, args: any): Promise<any> {
  const root = workspaceRoot();
  switch (name) {
    case 'get_project_info': {
      const files = await walk(root, 100);
      const manifests = ['package.json', 'composer.json', 'pyproject.toml', 'requirements.txt', 'Cargo.toml', 'go.mod', '*.csproj', 'manage.py', 'artisan'];
      return { workspace: path.basename(root), root, top_level_entries: (await fs.readdir(root)).filter(n => !BLOCKED.test(n)).slice(0, 100), detected_markers: manifests.filter(m => files.some(f => f === m || f.endsWith('/' + m))), visible_file_count_sample: files.length, active_file: vscode.window.activeTextEditor ? path.relative(root, vscode.window.activeTextEditor.document.uri.fsPath) : null };
    }
    case 'list_files': {
      const rel = args.relative_path || '.';
      const dir = rel === '.' ? root : await safePath(rel);
      const stat = await fs.stat(dir); if (!stat.isDirectory()) throw new Error('Path is not a directory.');
      const entries = await walk(dir, Math.min(Math.max(args.max_entries || 100, 1), 300));
      return { directory: rel, entries };
    }
    case 'read_file': {
      const target = await safePath(args.path); const stat = await fs.stat(target);
      if (!stat.isFile()) throw new Error('Path is not a file.');
      if (stat.size > MAX_FILE_BYTES) throw new Error(`File exceeds ${MAX_FILE_BYTES} byte limit.`);
      const content = await fs.readFile(target, 'utf8');
      if (content.includes('\u0000')) throw new Error('Binary files cannot be read.');
      const lines = content.split(/\r?\n/); const start = Math.max(1, args.start_line || 1); const end = Math.min(lines.length, args.end_line || lines.length);
      return { path: args.path, total_lines: lines.length, start_line: start, end_line: end, content: lines.slice(start - 1, end).map((line, i) => `${start + i}: ${line}`).join('\n') };
    }
    case 'search_code': {
      const query = String(args.query || ''); if (!query.trim() || query.length > 300) throw new Error('Search query must be 1–300 characters.');
      const files = (await walk(root, 5000)).filter(f => !f.endsWith('/') && (!args.file_glob || f.includes(args.file_glob)));
      const hits: any[] = []; const max = Math.min(Math.max(args.max_results || 40, 1), 100);
      for (const rel of files) {
        if (hits.length >= max) break;
        try { const full = await safePath(rel); const st = await fs.stat(full); if (st.size > MAX_FILE_BYTES) continue; const txt = await fs.readFile(full, 'utf8'); if (txt.includes('\u0000')) continue;
          txt.split(/\r?\n/).forEach((line, i) => { if (hits.length < max && line.toLowerCase().includes(query.toLowerCase())) hits.push({ path: rel, line: i + 1, text: line.slice(0, 500) }); });
        } catch { /* skip unreadable files */ }
      }
      return { query, matches: hits, truncated: hits.length >= max };
    }
    case 'get_active_editor': {
      const e = vscode.window.activeTextEditor; if (!e) return { active: false };
      let rel: string;
      try {
        const target = await safePath(path.relative(root, e.document.uri.fsPath));
        if (!(await fs.stat(target)).isFile()) return { active: false, message: 'The active editor is not a readable workspace file.' };
        rel = path.relative(root, target).split(path.sep).join('/');
      } catch {
        return { active: false, message: 'The active editor is outside the readable workspace scope.' };
      }
      return { active: true, path: rel, language: e.document.languageId, line: e.selection.active.line + 1, column: e.selection.active.character + 1, selection_nonempty: !e.selection.isEmpty, selected_line_range: { start: e.selection.start.line + 1, end: e.selection.end.line + 1 } };
    }
    case 'get_selected_code': {
      const e = vscode.window.activeTextEditor; if (!e || e.selection.isEmpty) return { selected: false, message: 'No code is currently selected.' };
      let rel: string;
      try {
        const target = await safePath(path.relative(root, e.document.uri.fsPath));
        if (!(await fs.stat(target)).isFile()) return { selected: false, message: 'The active editor is not a readable workspace file.' };
        rel = path.relative(root, target).split(path.sep).join('/');
      } catch {
        return { selected: false, message: 'The active editor is outside the readable workspace scope.' };
      }
      return { selected: true, path: rel, language: e.document.languageId, start_line: e.selection.start.line + 1, end_line: e.selection.end.line + 1, code: e.document.getText(e.selection).slice(0, 30000) };
    }
    case 'get_diagnostics': {
      const sev = args.severity || 'all'; const map: Record<string, vscode.DiagnosticSeverity> = { error: vscode.DiagnosticSeverity.Error, warning: vscode.DiagnosticSeverity.Warning, information: vscode.DiagnosticSeverity.Information };
      const realRoot = await fs.realpath(root);
      const diagnostics: any[] = [];
      for (const [uri, items] of vscode.languages.getDiagnostics()) {
        try {
          const lexical = path.resolve(uri.fsPath);
          const lexicalRelative = path.relative(root, lexical);
          if (!lexicalRelative || lexicalRelative.startsWith('..' + path.sep) || path.isAbsolute(lexicalRelative)) continue;
          const realTarget = await fs.realpath(lexical);
          const realRelative = path.relative(realRoot, realTarget);
          if (!realRelative || realRelative.startsWith('..' + path.sep) || path.isAbsolute(realRelative)) continue;
          const normalized = realRelative.split(path.sep).join('/');
          if (BLOCKED.test(normalized)) continue;
          for (const d of items) {
            if (sev !== 'all' && d.severity !== map[sev]) continue;
            diagnostics.push({ path: normalized, severity: ['error','warning','information','hint'][d.severity], start: { line: d.range.start.line + 1, column: d.range.start.character + 1 }, message: d.message, source: d.source, code: typeof d.code === 'object' ? d.code.value : d.code });
          }
        } catch { /* ignore deleted files and paths that cannot be resolved */ }
      }
      return { diagnostics: diagnostics.slice(0, Math.min(args.max_items || 150, 300)), total: diagnostics.length };
    }
    case 'get_git_status': return { status: await git(['status', '--short', '--branch']) };
    case 'get_git_diff': {
      const max = Math.min(Math.max(args.max_chars || 16000, 1000), 30000);
      const nameArgs = args.staged ? ['diff', '--cached', '--name-only'] : ['diff', '--name-only'];
      const names = (await git(nameArgs)).split(/\r?\n/).filter(Boolean).filter(n => !BLOCKED.test(n));
      let diff = '';
      for (const name of names) {
        if (diff.length >= max) break;
        try { await safePath(name); const part = await git(args.staged ? ['diff', '--cached', '--no-ext-diff', '--', name] : ['diff', '--no-ext-diff', '--', name]); diff += part; }
        catch { /* do not expose excluded or out-of-workspace paths */ }
      }
      return { diff: diff.slice(0, max), truncated: diff.length > max, total_chars: diff.length, included_files: names.length };
    }
    default: throw new Error(`Unsupported tool: ${name}`);
  }
}

async function startBridge(context: vscode.ExtensionContext) {
  if (server?.listening) return;
  const nextToken = crypto.randomBytes(32).toString('hex');
  const bridge = http.createServer(async (req, res) => {
    res.setHeader('content-type', 'application/json');
    if (req.method !== 'POST' || !req.url?.startsWith('/tools/')) { res.writeHead(404).end(JSON.stringify({ error: 'Not found' })); return; }
    if (req.headers.authorization !== `Bearer ${nextToken}`) { res.writeHead(401).end(JSON.stringify({ error: 'Unauthorized' })); return; }
    let raw = ''; for await (const chunk of req) { raw += chunk; if (raw.length > 100_000) { res.writeHead(413).end(JSON.stringify({ error: 'Request too large' })); return; } }
    try { const args = raw ? JSON.parse(raw) : {}; const name = decodeURIComponent(req.url.slice('/tools/'.length)); const data = await handleTool(name, args); res.writeHead(200).end(JSON.stringify(data)); }
    catch (e: any) { res.writeHead(400).end(JSON.stringify({ error: e?.message || 'Request failed' })); }
  });

  // Bind before replacing the shared token. A second VS Code window must not
  // invalidate the token of the window that already owns the fixed port.
  await new Promise<void>((resolve, reject) => {
    bridge.once('error', reject);
    bridge.listen(PORT, '127.0.0.1', resolve);
  });

  const tokenDir = path.join(context.globalStorageUri.fsPath, 'bridge');
  await fs.mkdir(tokenDir, { recursive: true, mode: 0o700 });
  await fs.writeFile(path.join(tokenDir, 'token'), nextToken, { mode: 0o600 });
  const homeDir = path.join(os.homedir(), '.devbridge');
  await fs.mkdir(homeDir, { recursive: true, mode: 0o700 });
  const homeTokenPath = path.join(homeDir, 'bridge-token');
  await fs.writeFile(homeTokenPath, nextToken, { mode: 0o600 });
  await fs.chmod(homeTokenPath, 0o600);

  token = nextToken;
  server = bridge;
  output.appendLine(`DevBridge local bridge listening on 127.0.0.1:${PORT}`);
}

export async function activate(context: vscode.ExtensionContext) {
  output = vscode.window.createOutputChannel('DevBridge'); context.subscriptions.push(output);
  const start = vscode.commands.registerCommand('devbridge.start', async () => {
    if (server?.listening) { vscode.window.showInformationMessage('DevBridge is already running.'); return; }
    try { await startBridge(context); vscode.window.showInformationMessage('DevBridge is connected to this VS Code workspace.'); }
    catch (e: any) { vscode.window.showErrorMessage(`DevBridge failed to start: ${e.message}. Another VS Code window may already own the local bridge.`); }
  });
  const status = vscode.commands.registerCommand('devbridge.status', () => vscode.window.showInformationMessage(server?.listening ? `DevBridge running on localhost:${PORT}` : 'DevBridge is stopped.'));
  context.subscriptions.push(start, status);
  await startBridge(context).catch(e => output.appendLine(`Bridge startup failed: ${e.message}. If another VS Code window is open, it may own port ${PORT}.`));
}
export function deactivate() { server?.close(); }
