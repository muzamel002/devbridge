import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';

const VERSION = '2025-11-25';
const TOKEN_FILE = path.join(os.homedir(), '.devbridge', 'bridge-token');
const PORT = 43821;
const tools = [
  { name: 'get_project_info', description: 'Get metadata and a compact overview of the active VS Code workspace.', inputSchema: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'list_files', description: 'List files and directories inside the active workspace. Respects ignored and sensitive paths.', inputSchema: { type: 'object', properties: { relative_path: { type: 'string', description: 'Workspace-relative directory; defaults to the workspace root.' }, max_entries: { type: 'integer', minimum: 1, maximum: 300 } }, additionalProperties: false } },
  { name: 'read_file', description: 'Read a text file from the active workspace. Secret-like files are blocked.', inputSchema: { type: 'object', properties: { path: { type: 'string', description: 'Workspace-relative file path.' }, start_line: { type: 'integer', minimum: 1 }, end_line: { type: 'integer', minimum: 1 } }, required: ['path'], additionalProperties: false } },
  { name: 'search_code', description: 'Search text in source files within the active workspace, excluding ignored and sensitive paths.', inputSchema: { type: 'object', properties: { query: { type: 'string', minLength: 1 }, max_results: { type: 'integer', minimum: 1, maximum: 100 }, file_glob: { type: 'string', description: 'Optional simple filename/path substring filter.' } }, required: ['query'], additionalProperties: false } },
  { name: 'get_active_editor', description: 'Get the active VS Code file path, language, cursor position, and visible selection metadata.', inputSchema: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'get_selected_code', description: 'Get the code currently selected in the VS Code editor.', inputSchema: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'get_diagnostics', description: 'Get current VS Code diagnostics (errors, warnings, and information) for the workspace.', inputSchema: { type: 'object', properties: { severity: { type: 'string', enum: ['all', 'error', 'warning', 'information'] }, max_items: { type: 'integer', minimum: 1, maximum: 300 } }, additionalProperties: false } },
  { name: 'get_git_status', description: 'Get read-only Git status for the active workspace.', inputSchema: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'get_git_diff', description: 'Get a read-only Git diff for the active workspace. Output is truncated to a safe size.', inputSchema: { type: 'object', properties: { staged: { type: 'boolean' }, max_chars: { type: 'integer', minimum: 1000, maximum: 30000 } }, additionalProperties: false } }
];

async function getToken() {
  try { return (await fs.readFile(TOKEN_FILE, 'utf8')).trim(); }
  catch { throw new Error('DevBridge token not found. Start or reload the DevBridge VS Code extension first.'); }
}

async function callBridge(name, args) {
  const token = await getToken();
  const response = await fetch(`http://127.0.0.1:${PORT}/tools/${encodeURIComponent(name)}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify(args ?? {}),
    signal: AbortSignal.timeout(15000)
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || `DevBridge extension returned HTTP ${response.status}`);
  return body;
}

function send(message) { process.stdout.write(JSON.stringify(message) + '\n'); }
function result(id, value) { send({ jsonrpc: '2.0', id, result: value }); }
function error(id, code, message) { send({ jsonrpc: '2.0', id, error: { code, message } }); }

let buffer = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', chunk => {
  buffer += chunk;
  let index;
  while ((index = buffer.indexOf('\n')) >= 0) {
    const line = buffer.slice(0, index).trim(); buffer = buffer.slice(index + 1);
    if (line) handle(line).catch(() => {});
  }
});

async function handle(line) {
  let msg;
  try { msg = JSON.parse(line); } catch { return; }
  if (msg.method === 'notifications/initialized' || msg.method === 'notifications/cancelled') return;
  if (msg.method === 'initialize') {
    return result(msg.id, { protocolVersion: VERSION, capabilities: { tools: {} }, serverInfo: { name: 'devbridge', version: '0.1.0' } });
  }
  if (msg.method === 'ping') return result(msg.id, {});
  if (msg.method === 'tools/list') return result(msg.id, { tools });
  if (msg.method === 'tools/call') {
    const name = msg.params?.name;
    if (!tools.some(t => t.name === name)) return error(msg.id, -32602, `Unknown tool: ${name}`);
    try {
      const data = await callBridge(name, msg.params?.arguments ?? {});
      return result(msg.id, { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }], isError: false });
    } catch (e) {
      return result(msg.id, { content: [{ type: 'text', text: `DevBridge error: ${e.message}` }], isError: true });
    }
  }
  if (msg.id !== undefined) error(msg.id, -32601, `Method not found: ${msg.method}`);
}
