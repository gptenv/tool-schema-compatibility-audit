import test from 'node:test';
import assert from 'node:assert/strict';
import { auditToolSchemas, example, freeSchema } from '../audit.mjs';

test('flags OpenAI strict required/additionalProperties constraints and Gemini legacy keywords', () => {
  const result = auditToolSchemas(example);
  assert.ok(result.findings.some(f => f.code === 'property-not-required' && f.path.endsWith('.limit')));
  assert.ok(result.findings.some(f => f.code === 'additional-properties-not-false'));
  assert.ok(result.findings.some(f => f.code === 'additional-properties-review'));
  assert.equal(result.summary.finding_count, result.findings.length);
});

test('accepts a strict compatible schema without errors', () => {
  const result = auditToolSchemas({
    tools: [{ name: 'lookup', inputSchema: { type: 'object', properties: { q: { type: ['string', 'null'] } }, required: ['q'], additionalProperties: false } }],
    targets: ['openai_responses_strict'],
  });
  assert.equal(result.summary.errors, 0);
  assert.equal(result.tools[0].status, 'no_known_issues');
});

test('checks required names and non-object roots structurally', () => {
  const result = auditToolSchemas({
    tools: [{ name: 'broken', inputSchema: { type: 'array', required: ['missing'] } }],
    targets: ['json_schema_structure'],
  });
  assert.ok(result.findings.some(f => f.code === 'root-not-object'));
});

test('limits the free schema to two tools and targets', () => {
  assert.throws(() => freeSchema.parse({ tools: [example.tools[0], example.tools[0], example.tools[0]], targets: ['openai_responses_strict'] }));
});
