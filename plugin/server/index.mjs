import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { timingSafeEqual } from 'node:crypto';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';

const VERSION = '0.2.0';
const TOKEN_FILE = path.join(os.homedir(), '.devbridge', 'bridge-token');
const BRIDGE_PORT = 43821;
const HTTP_PORT = Number(process.env.DEVBRIDGE_MCP_PORT || 43822);

const tools = [
  { name: 'get_project_info', description: 'Get metadata and a compact overview of the active VS Code workspace.', inputSchema: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'list_files', description: 'List files and directories inside the active workspace. Respects ignored and sensitive paths.', inputSchema: { type: 'object', properties: { relative_path: { type: 'string', description: 'Workspace-relative directory; defaults to the workspace root.' }, max_entries: { type: 'integer', minimum: 1, maximum: 300 } }, additionalProperties: false } },
  { name: 'read_file', description: 'Read a text file from the active workspace. Secret-like files are blocked.', inputSchema: { type: 'object', properties: { path: { type: 'string', description: 'Workspace-relative file path.' }, start_line: { type: 'integer', minimum: 1 }, end_line: { type: 'integer', minimum: 1 } }, required: ['path'], additionalProperties: false } },
  { name: 'search_code', description: 'Search text in source files within the active workspace, excluding ignored and sensitive paths.', inputSchema: { type: 'object', properties: { query: { type: 'string', minLength: 1 }, max_results: { type: 'integer', minimum: 1, maximum: 100 }, file_glob: { type: 'string', description: 'Optional simple filename/path substring filter.' } }, required: ['query'], additionalProperties: false } },
  { name: 'get_active_editor', description: 'Get the active VS Code file path, language, cursor position, and visible selection metadata.', inputSchema: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'get_selected_code', description: 'Get the code currently selected in the VS Code editor.', inputSchema: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'get_diagnostics', description: 'Get current VS Code diagnostics (errors, warnings, and information) for eligible workspace files.', inputSchema: { type: 'object', properties: { severity: { type: 'string', enum: ['all', 'error', 'warning', 'information'] }, max_items: { type: 'integer', minimum: 1, maximum: 300 } }, additionalProperties: false } },
  { name: 'get_git_status', description: 'Get read-only Git status for the active workspace.', inputSchema: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'get_git_diff', description: 'Get a read-only Git diff for the active workspace. Output is truncated to a safe size.', inputSchema: { type: 'object', properties: { staged: { type: 'boolean' }, max_chars: { type: 'integer', minimum: 1000, maximum: 30000 } }, additionalProperties: false } }
];

async function getToken() {
  try { return (await fs.readFile(TOKEN_FILE, 'utf8')).trim(); }
  catch { throw new Error('DevBridge token not found. Start the DevBridge VS Code extension first.'); }
}

async function callBridge(name, args) {
  const token = await getToken();
  const response = await fetch(`http://127.0.0.1:${BRIDGE_PORT}/tools/${encodeURIComponent(name)}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify(args ?? {}),
    signal: AbortSignal.timeout(15000)
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || `DevBridge extension returned HTTP ${response.status}`);
  return body;
}

function createMcpServer() {
  const server = new Server({ name: 'devbridge', version: VERSION }, { capabilities: { tools: {} } });
  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools }));
  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const name = request.params.name;
    if (!tools.some(tool => tool.name === name)) {
      return { content: [{ type: 'text', text: `Unknown DevBridge tool: ${name}` }], isError: true };
    }
    try {
      const data = await callBridge(name, request.params.arguments ?? {});
      return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }], isError: false };
    } catch (error) {
      return { content: [{ type: 'text', text: `DevBridge error: ${error instanceof Error ? error.message : String(error)}` }], isError: true };
    }
  });
  return server;
}

async function startStdio() {
  const server = createMcpServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

async function startHttp() {
  const expectedToken = process.env.DEVBRIDGE_MCP_TOKEN;
  const httpServer = http.createServer(async (req, res) => {
    if (req.url?.split('?')[0] !== '/mcp') {
      res.writeHead(404).end('Not found');
      return;
    }
    if (!['POST', 'GET', 'DELETE'].includes(req.method || '')) {
      res.writeHead(405, { Allow: 'GET, POST, DELETE' }).end('Method not allowed');
      return;
    }
    if (expectedToken) {
      const supplied = req.headers.authorization?.startsWith('Bearer ')
        ? req.headers.authorization.slice(7)
        : '';
      const a = Buffer.from(supplied);
      const b = Buffer.from(expectedToken);
      if (a.length !== b.length || !timingSafeEqual(a, b)) {
        res.writeHead(401, { 'WWW-Authenticate': 'Bearer' }).end('Unauthorized');
        return;
      }
    }
    try {
      await transport.handleRequest(req, res);
    } catch (error) {
      if (!res.headersSent) res.writeHead(500).end('MCP request failed');
      else res.end();
      process.stderr.write(`DevBridge MCP HTTP error: ${error instanceof Error ? error.message : String(error)}\n`);
    }
  });

  // Stateless Streamable HTTP keeps the endpoint simple for local tunnel clients.
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  const mcpServer = createMcpServer();
  await mcpServer.connect(transport);

  await new Promise((resolve, reject) => {
    httpServer.once('error', reject);
    httpServer.listen(HTTP_PORT, '127.0.0.1', resolve);
  });
  process.stderr.write(`DevBridge Streamable HTTP MCP endpoint: http://127.0.0.1:${HTTP_PORT}/mcp\n`);
}

if (process.env.DEVBRIDGE_TRANSPORT === 'http') {
  await startHttp();
} else {
  await startStdio();
}
