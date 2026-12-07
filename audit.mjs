import { z } from 'zod';

const schema = z.record(z.string(), z.unknown());
export const toolSchema = z.object({
  name: z.string().min(1).max(128),
  inputSchema: schema,
});
export const auditSchema = z.object({
  tools: z.array(toolSchema).min(1).max(100),
  targets: z.array(z.enum(['openai_responses_strict', 'gemini_legacy_function_calling', 'json_schema_structure'])).min(1).max(3),
});

export const example = {
  tools: [
    {
      name: 'search_records',
      inputSchema: {
        type: 'object',
        properties: {
          query: { type: 'string', pattern: '^[a-zA-Z0-9 ]{2,}$' },
          limit: { type: 'integer', minimum: 1, maximum: 50 },
          filters: { type: 'object', additionalProperties: { type: 'string' } },
        },
        required: ['query'],
      },
    },
  ],
  targets: ['openai_responses_strict', 'gemini_legacy_function_calling', 'json_schema_structure'],
};

const openaiUrl = 'https://developers.openai.com/api/docs/guides/function-calling';
const geminiUrl = 'https://ai.google.dev/gemini-api/docs/function-calling';

function issue(target, severity, code, path, message, recommendation, source) {
  return { target, severity, code, path, message, recommendation, source };
}

function walk(node, fn, path = '$', seen = new Set()) {
  if (!node || typeof node !== 'object' || seen.has(node)) return;
  seen.add(node);
  fn(node, path);
  for (const [key, value] of Object.entries(node)) {
    if (Array.isArray(value)) value.forEach((child, i) => walk(child, fn, `${path}.${key}[${i}]`, seen));
    else if (value && typeof value === 'object') walk(value, fn, `${path}.${key}`, seen);
  }
}

function collectStructureIssues(tool, target) {
  const findings = [];
  const root = tool.inputSchema;
  if (root.type !== 'object') findings.push(issue(target, 'error', 'root-not-object', '$.inputSchema.type', 'Tool inputSchema root is not an object.', 'Use an object schema at the inputSchema root.', 'https://modelcontextprotocol.io/specification/2025-06-18/server/tools'));
  walk(root, (node, path) => {
    if (node.$ref && typeof node.$ref !== 'string') findings.push(issue(target, 'error', 'invalid-ref', `${path}.$ref`, '$ref must be a string.', 'Use a local JSON Pointer or a valid URI reference.', 'https://json-schema.org/understanding-json-schema/structuring'));
    if (node.type === 'object' && node.properties !== undefined && (!node.properties || typeof node.properties !== 'object' || Array.isArray(node.properties))) {
      findings.push(issue(target, 'error', 'invalid-properties', `${path}.properties`, 'Object properties must be an object.', 'Provide a JSON object for properties.', 'https://json-schema.org/understanding-json-schema/reference/object'));
    }
    if (Array.isArray(node.required) && node.properties && typeof node.properties === 'object') {
      for (const key of node.required) if (!(key in node.properties)) findings.push(issue(target, 'error', 'required-property-missing', `${path}.required`, `Required property '${key}' is not declared in properties.`, 'Add the property definition or remove it from required.', 'https://json-schema.org/understanding-json-schema/reference/object'));
    }
  });
  return findings;
}

function auditOpenAIStrict(tool) {
  const findings = collectStructureIssues(tool, 'openai_responses_strict');
  if (tool.inputSchema.type !== 'object') return findings;
  walk(tool.inputSchema, (node, path) => {
    if (node.type === 'object') {
      if (node.additionalProperties !== false) findings.push(issue('openai_responses_strict', 'error', 'additional-properties-not-false', `${path}.additionalProperties`, 'OpenAI strict mode requires additionalProperties:false on every object.', 'Set additionalProperties to false; if extra keys are needed, declare them explicitly or use non-strict mode.', openaiUrl));
      const props = node.properties && typeof node.properties === 'object' && !Array.isArray(node.properties) ? node.properties : {};
      const required = new Set(Array.isArray(node.required) ? node.required : []);
      for (const key of Object.keys(props)) if (!required.has(key)) findings.push(issue('openai_responses_strict', 'error', 'property-not-required', `${path}.properties.${key}`, `Property '${key}' is not listed as required, which strict mode rejects.`, 'List every property in required. To preserve optional semantics, allow null in that property’s type.', openaiUrl));
    }
    if (node.type && Array.isArray(node.type) && !node.type.includes('null')) findings.push(issue('openai_responses_strict', 'warning', 'multi-type-needs-review', `${path}.type`, 'This union type may need provider-specific normalization.', 'Confirm the exact supported JSON Schema subset for the model and endpoint you use.', openaiUrl));
  });
  return findings;
}

const geminiLegacyKeywords = new Set(['$schema', '$id', '$ref', '$defs', '$anchor', 'const', 'default', 'examples', 'unevaluatedProperties', 'dependentRequired', 'dependentSchemas', 'propertyNames', 'contains', 'prefixItems', 'patternProperties', 'if', 'then', 'else', 'not', 'oneOf', 'allOf']);
function auditGeminiLegacy(tool) {
  const findings = collectStructureIssues(tool, 'gemini_legacy_function_calling');
  walk(tool.inputSchema, (node, path) => {
    for (const key of Object.keys(node)) {
      if (geminiLegacyKeywords.has(key)) findings.push(issue('gemini_legacy_function_calling', 'warning', 'keyword-may-not-map', `${path}.${key}`, `The legacy Gemini function-calling Schema profile may not accept or preserve '${key}'.`, 'Use Gemini parametersJsonSchema where available, or remove/transform this keyword and validate the original schema in your application.', geminiUrl));
    }
    if (Object.hasOwn(node, 'additionalProperties')) findings.push(issue('gemini_legacy_function_calling', 'warning', 'additional-properties-review', `${path}.additionalProperties`, 'Gemini function-calling reports have documented API/model-specific behavior for additionalProperties.', 'Test against the exact API surface/model; consider declaring explicit object properties.', 'https://discuss.ai.google.dev/t/function-call-tool-with-additionalproperties-in-parameters-json-schema-fail-with-malformed-function-call/119910'));
    if (node.type === 'object' && node.additionalProperties && typeof node.additionalProperties === 'object' && (!node.properties || Object.keys(node.properties).length === 0)) findings.push(issue('gemini_legacy_function_calling', 'warning', 'open-object-review', `${path}.additionalProperties`, 'An open-ended object without declared properties has triggered function-schema validation errors in some Gemini versions.', 'Consider a fixed property schema or a JSON string with application-side parsing, then verify current provider behavior.', 'https://discuss.ai.google.dev/t/gemini-api-2-0-flash-exp-requires-non-empty-properties-for-open-ended-object-parameters/64086'));
    if (Array.isArray(node.type) && node.type.length > 1) findings.push(issue('gemini_legacy_function_calling', 'warning', 'union-type-review', `${path}.type`, 'Some Gemini function-calling schema surfaces have rejected JSON Schema type arrays.', 'Use a single provider-supported type or test the exact model/API path.', 'https://discuss.ai.google.dev/t/gemini-rejects-tool-json-schema-with-array-of-types/4580'));
    if (node.type === 'object' && node.properties && Object.keys(node.properties).length === 0) findings.push(issue('gemini_legacy_function_calling', 'warning', 'empty-object-properties', `${path}.properties`, 'Some Gemini function-calling schema surfaces reject empty object properties.', 'Use a non-empty object schema or a provider-supported alternative.', geminiUrl));
  });
  return findings;
}

function auditJsonStructure(tool) {
  return collectStructureIssues(tool, 'json_schema_structure');
}

const audits = {
  openai_responses_strict: auditOpenAIStrict,
  gemini_legacy_function_calling: auditGeminiLegacy,
  json_schema_structure: auditJsonStructure,
};

export function auditToolSchemas(input) {
  const data = auditSchema.parse(input);
  const findings = [];
  const tools = data.tools.map(tool => {
    const issues = data.targets.flatMap(target => audits[target](tool));
    findings.push(...issues.map(finding => ({ tool: tool.name, ...finding })));
    return { name: tool.name, finding_count: issues.length, status: issues.some(x => x.severity === 'error') ? 'issues_found' : issues.length ? 'review' : 'no_known_issues' };
  });
  return {
    report: 'static_schema_compatibility_review',
    tools,
    summary: { tool_count: tools.length, target_count: data.targets.length, finding_count: findings.length, errors: findings.filter(x => x.severity === 'error').length, warnings: findings.filter(x => x.severity === 'warning').length },
    findings,
    limitations: ['Static checks only; this report does not call provider APIs or prove runtime acceptance.', 'Provider schema behavior changes by model, endpoint, SDK version and API surface; verify cited documentation and test before production.', 'Warnings indicate compatibility risk or uncertainty, not confirmed provider rejection.'],
  };
}

export const freeSchema = auditSchema.extend({ tools: auditSchema.shape.tools.max(2), targets: auditSchema.shape.targets.max(2) });
