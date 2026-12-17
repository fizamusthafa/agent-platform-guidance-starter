import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { assess, cardUpdate, policyPrompt } from '../src/guidance.mjs';
import { createHttpServer, TOOL_NAME, WIDGET_URI } from '../src/server.mjs';

const defaultAnswers = { audience: 'team', channel: 'm365', direction: 'employee', job: 'general' };

test('public routing distinguishes employee, managed, and out-of-scope use cases', () => {
  for (const [changes, id] of [
    [{}, 'chat'],
    [{ job: 'dedicated' }, 'declarative'],
    [{ job: 'crossApp' }, 'cowork'],
    [{ job: 'crossApp', direction: 'organization' }, 'studio'],
    [{ job: 'standard', channel: 'teams', direction: 'organization' }, 'standard'],
    [{ job: 'managed' }, 'studio'],
    [{ audience: 'external', job: 'managed' }, 'review'],
    [{ channel: 'custom', job: 'dedicated' }, 'review'],
    [{ channel: 'teams', job: 'crossApp' }, 'review'],
    [{ job: 'customEngine' }, 'review'],
  ]) {
    assert.equal(assess({ ...defaultAnswers, ...changes }).id, id, JSON.stringify(changes));
  }
  assert.throws(() => assess({ ...defaultAnswers, job: 'unrecognized' }), /valid answer/);
});

test('policy handoff carries the choices and baseline and asks for cited rules', () => {
  const prompt = policyPrompt(defaultAnswers, assess(defaultAnswers));
  assert.match(prompt, /Who will use the agent\? A team or employees/);
  assert.match(prompt, /Public guidance baseline: Microsoft 365 Copilot Chat with plugins/);
  assert.match(prompt, /cite the policy ID, section, and owner/);
  assert.match(prompt, /If no approved company policy is available, say so/);
});

test('leaving full screen reports only the answers the user changed in the card', () => {
  const answers = { ...defaultAnswers, job: 'crossApp' };
  assert.equal(cardUpdate(answers, assess(answers), defaultAnswers),
    'In the assessment card I changed "What does it need to do?" to "Carry out complex work across apps under employee direction". It now recommends Microsoft Copilot Cowork.');
  assert.equal(cardUpdate(defaultAnswers, assess(defaultAnswers), defaultAnswers), '');
});

test('MCP client can discover, open, prefill, and read the same widget as the preview', { timeout: 10000 }, async (t) => {
  const http = await createHttpServer();
  http.listen(0, '127.0.0.1');
  await once(http, 'listening');
  const base = `http://127.0.0.1:${http.address().port}`;
  const client = new Client({ name: 'integration-test', version: '1.0.0' });
  t.after(async () => {
    await client.close();
    await new Promise((resolve) => {
      http.close(resolve);
      http.closeAllConnections();
    });
  });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`)));

  const { tools } = await client.listTools();
  assert.equal(tools.length, 1);
  assert.equal(tools[0].name, TOOL_NAME);
  assert.equal(tools[0]._meta.ui.resourceUri, WIDGET_URI);
  assert.equal(tools[0].inputSchema.additionalProperties, false);

  const empty = await client.callTool({ name: TOOL_NAME, arguments: {} });
  assert.deepEqual(empty.structuredContent, { answers: {} });
  const result = await client.callTool({ name: TOOL_NAME, arguments: defaultAnswers });
  assert.deepEqual(result.structuredContent, { answers: defaultAnswers, recommendation: assess(defaultAnswers) });
  assert.equal(result._meta.ui.resourceUri, WIDGET_URI);
  assert.match(result.content[0].text, /Source: https:\/\/learn\.microsoft\.com/);
  const invalid = await client.callTool({ name: TOOL_NAME, arguments: { ...defaultAnswers, policyText: 'unlisted input' } });
  assert.equal(invalid.isError, true);

  const { contents: [resource] } = await client.readResource({ uri: WIDGET_URI });
  const { contents: [alias] } = await client.readResource({ uri: 'ui://agent-guidance/assessment-v1.html' });
  assert.equal(alias.text, resource.text);
  assert.equal(resource.mimeType, 'text/html;profile=mcp-app');
  assert.match(resource.text, /Who will use the agent, and where\?/);
  assert.match(resource.text, /<script type="module">/);
  assert.ok(Buffer.byteLength(resource.text) < 1024 * 1024);
  assert.equal(await (await fetch(base)).text(), resource.text);
  assert.equal(await (await fetch(`${base}/healthz`)).text(), 'ok');
  assert.equal((await fetch(`${base}/mcp`, { method: 'POST', headers: { Origin: 'https://other.example' } })).status, 403);
});
