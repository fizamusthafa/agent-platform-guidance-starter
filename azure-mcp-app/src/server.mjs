import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { registerAppResource, registerAppTool, RESOURCE_MIME_TYPE } from '@modelcontextprotocol/ext-apps/server';
import { z } from 'zod';
import { assess, questions } from './guidance.mjs';

export const WIDGET_URI = 'ui://agent-guidance/assessment-v2.html';
// Copilot caches widgets by URI; keep older URIs serving the current widget.
const WIDGET_ALIASES = ['ui://agent-guidance/assessment-v1.html'];
export const TOOL_NAME = 'show_platform_assessment';
const ui = { resourceUri: WIDGET_URI, visibility: ['model'] };
const inputSchema = z.strictObject(Object.fromEntries(
  Object.entries(questions).map(([key, { prompt, options }]) => [
    key, z.enum(Object.keys(options)).describe(`${prompt} ${Object.entries(options).map(([id, label]) => `${id}: ${label}`).join('; ')}`).optional(),
  ]),
));

function createMcpServer(html) {
  const server = new McpServer({ name: 'agent-platform-guidance', version: '1.0.0' });
  registerAppTool(server, TOOL_NAME, {
    title: 'Agent platform assessment',
    description: 'Open the interactive agent platform assessment, or return the public guidance baseline when all four choices are known. Supply only the listed choices; never send company policy text or internal documents.',
    inputSchema,
    annotations: { readOnlyHint: true, openWorldHint: false },
    _meta: { ui },
  }, async (answers) => {
    const recommendation = Object.keys(questions).every((key) => answers[key]) ? assess(answers) : undefined;
    return {
      content: [{ type: 'text', text: recommendation
        ? `${recommendation.title}. ${recommendation.reason} Before you build: ${recommendation.check} Source: ${recommendation.source}`
        : 'The assessment is ready. If the widget is unavailable, ask who will use the agent, where, who directs the work, and what it needs to do.' }],
      structuredContent: recommendation ? { answers, recommendation } : { answers },
      _meta: { ui },
    };
  });

  for (const uri of [WIDGET_URI, ...WIDGET_ALIASES]) {
    registerAppResource(server, uri === WIDGET_URI ? 'Agent platform assessment' : `Agent platform assessment (${uri})`, uri, {}, async () => ({
      contents: [{ uri, mimeType: RESOURCE_MIME_TYPE, text: html }],
    }));
  }
  return server;
}

export async function createHttpServer({ allowedOrigins = [] } = {}) {
  const html = await readFile(new URL('../dist/assessment.html', import.meta.url), 'utf8');
  return createServer(async (req, res) => {
    const path = req.url?.split('?')[0];
    if (req.method === 'GET' && path === '/healthz') {
      res.writeHead(200, { 'Content-Type': 'text/plain' }).end('ok');
      return;
    }
    if (req.method === 'GET' && path === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(html);
      return;
    }
    if (path !== '/mcp') {
      res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found');
      return;
    }
    if (req.headers.origin && !allowedOrigins.includes(req.headers.origin)) {
      res.writeHead(403, { 'Content-Type': 'text/plain' }).end('Origin not allowed');
      return;
    }
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    const server = createMcpServer(html);
    res.once('close', () => {
      void server.close().catch((error) => console.error('MCP close failed:', error.message));
    });
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res);
    } catch (error) {
      console.error('MCP request failed:', error.message);
      if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'text/plain' }).end('MCP request failed');
      else if (!res.writableEnded) res.destroy();
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const host = process.env.HOST ?? '127.0.0.1';
  const port = Number(process.env.PORT ?? '8080');
  const allowedOrigins = (process.env.MCP_ALLOWED_ORIGINS ?? '').split(',').map((value) => value.trim()).filter(Boolean);
  const http = await createHttpServer({ allowedOrigins });
  http.listen(port, host, () => console.log(`Agent guidance listening on ${host}:${port}`));
}
