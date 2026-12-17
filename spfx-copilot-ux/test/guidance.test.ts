import assert from 'node:assert/strict';
import test from 'node:test';
import { z } from 'zod';
import * as azure from '../../azure-mcp-app/src/guidance.mjs';
import { assess, cardUpdate, isComplete, modelContext, policyPrompt, propertiesSchema, questionKeys, questions, sanitize } from '../src/model/guidance.ts';

const defaults = { audience: 'team', channel: 'm365', direction: 'employee', job: 'general' };

function* combinations(keys = questionKeys, current = {}) {
  if (!keys.length) { yield current; return; }
  const [key, ...rest] = keys;
  for (const option of Object.keys(questions[key].options)) yield* combinations(rest, { ...current, [key]: option });
}

test('leaving full screen sends the same change report as the Azure card, and nothing when unchanged or incomplete', () => {
  for (const answers of combinations()) {
    assert.equal(cardUpdate(answers, defaults), azure.cardUpdate(answers, azure.assess(answers), defaults), JSON.stringify(answers));
  }
  assert.equal(cardUpdate(defaults, defaults), '');
  assert.equal(cardUpdate({ ...defaults, job: undefined }, {}), '');
});

test('the SPFx and Azure versions give the same recommendation and policy prompt for every answer', () => {
  assert.deepEqual(questions, azure.questions);
  let count = 0;
  for (const answers of combinations()) {
    const recommendation = assess(answers);
    assert.deepEqual(recommendation, azure.assess(answers), JSON.stringify(answers));
    assert.equal(policyPrompt(answers, recommendation), azure.policyPrompt(answers, recommendation));
    count++;
  }
  assert.equal(count, 108);
});

test('model-supplied properties are limited to known enum values', () => {
  assert.deepEqual(sanitize({ ...defaults, job: 'unlisted', policyText: 'internal' }), { audience: 'team', channel: 'm365', direction: 'employee' });
  assert.deepEqual(sanitize('not an object'), {});
  assert.equal(isComplete(sanitize({ ...defaults, job: 'toString' })), false);
  assert.throws(() => assess({ ...defaults, job: 'constructor' }), /valid answer/);

  const schema = z.toJSONSchema(propertiesSchema, { target: 'draft-7' });
  assert.equal(schema.additionalProperties, false);
  assert.deepEqual(Object.keys(schema.properties), questionKeys);
  assert.deepEqual(schema.required ?? [], []);
  assert.deepEqual(schema.properties.job.enum, Object.keys(questions.job.options));
  // SharePoint embeds tool properties in a bootstrap URL capped near 8,190 characters.
  const largest = { audience: 'external', channel: 'custom', direction: 'organization', job: 'customEngine' };
  assert.ok(encodeURIComponent(JSON.stringify(largest)).length < 500);
});

test('Copilot context tracks progress and states the baseline once complete', () => {
  assert.match(modelContext({}), /no answers yet/);
  assert.match(modelContext({ audience: 'self' }), /Answers so far:\nWho will use the agent\? Just me/);
  const done = modelContext(defaults);
  assert.match(done, /completed the agent platform assessment/);
  assert.match(done, /Public guidance baseline: Microsoft 365 Copilot Chat with plugins\. Check plugin access/);
});