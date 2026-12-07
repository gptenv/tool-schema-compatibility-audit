import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { HTTPFacilitatorClient } from '@x402/core/server';
import { ExactEvmScheme } from '@x402/evm/exact/server';
import { paymentMiddleware, x402ResourceServer } from '@x402/hono';
import { z } from 'zod';
import { auditToolSchemas, auditSchema, example } from './audit.mjs';
import { compatibilityOutput } from './mcp-output-schemas.mjs';
import { createCompatibilityMcpHandler } from './mcp-server.mjs';
import { buildPaymentPage } from './payment-page.mjs';
import { createStripeCheckoutSession, retrieveStripePaidReport, stripePrice } from './stripe-payment.mjs';

const name = 'MCP Tool Schema Compatibility Audit';
const path = '/v1/schema-audit';
const operationId = 'audit_mcp_tool_schema_compatibility';
const description = 'Check supplied MCP tool input schemas against documented OpenAI Responses strict-mode requirements, Gemini legacy function-calling risks, and JSON Schema structure rules; return field-level findings with sources.';
const price = '0.05';
const network = 'eip155:8453';
const baseUsdc = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';
const mcp = createCompatibilityMcpHandler('https://tool-schema-compatibility-audit.defcronyke.workers.dev');

const escapeHTML = value => String(value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const shellQuote = value => "'" + value.replaceAll("'", "'\\''") + "'";

const app = new Hono();
app.use('/v1/*', cors({ allowMethods: ['GET', 'POST'], allowHeaders: ['Content-Type', 'Payment-Signature'], exposeHeaders: ['Payment-Required', 'Payment-Response'], maxAge: 600 }));
app.use('/mcp', cors({ allowMethods: ['GET', 'POST', 'DELETE'], allowHeaders: ['Content-Type', 'Accept', 'Mcp-Session-Id', 'MCP-Protocol-Version', 'Last-Event-ID'], exposeHeaders: ['Mcp-Session-Id', 'MCP-Protocol-Version'], maxAge: 600 }));
app.use('/v1/stripe-*', cors({ allowMethods: ['POST'], allowHeaders: ['Content-Type'], maxAge: 600 }));
app.use(path, bodyLimit({ maxSize: 262144 }));
app.all('/mcp', c => mcp(c.req.raw, c.env, c.executionCtx));

app.get('/health', c => c.json({ status: 'ok' }));
app.get('/example', c => c.json({ request: example, result: auditToolSchemas(example) }));
app.get('/payments', c => c.html(buildPaymentPage({ name, price, stripeConfigured: Boolean(c.env.STRIPE_SECRET_KEY) }), 200, { 'Cache-Control': 'no-store' }));
app.get('/openapi.json', c => c.json({
  openapi: '3.1.0', info: { title: name, version: '0.1.0', description, contact: { name: 'Jeremy Carter', email: 'jeremy@jeremycarter.ca' } },
  paths: {
    [path]: { post: { operationId, summary: description, requestBody: { required: true, content: { 'application/json': { schema: z.toJSONSchema(auditSchema), example } } }, responses: { 200: { description: 'Compatibility report', content: { 'application/json': { schema: z.toJSONSchema(compatibilityOutput) } } }, 402: { description: 'Requires x402 payment on Base' } } } },
    '/v1/stripe-checkout': { post: { summary: 'Create Stripe Checkout for one full report', responses: { 200: { description: 'Checkout session' }, 503: { description: 'Stripe is not configured' } } } },
    '/v1/stripe-result': { post: { summary: 'Retrieve a report after payment confirmation', responses: { 200: { description: 'Paid report' }, 400: { description: 'Payment does not match the report' } } } },
    '/mcp': { get: { summary: 'MCP Streamable HTTP endpoint' }, post: { summary: 'MCP JSON-RPC endpoint' } },
  },
}));

app.get('/', c => {
  const origin = new URL(c.req.url).origin;
  const command = `curl -fsS ${shellQuote(origin + '/example')} | jq -c '.request' > request.json\nnpx agentcash@0.17.1 fetch ${shellQuote(origin + path)} -m POST -H 'Content-Type: application/json' -b "$(cat request.json)" --payment-protocol x402 --payment-network base --max-amount ${price}`;
  return c.html(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escapeHTML(name)}</title><style>body{max-width:52rem;margin:3rem auto;padding:0 1.2rem;font:1rem/1.55 system-ui}pre{overflow:auto;background:#f4f4f5;padding:1rem}code{overflow-wrap:anywhere}</style><main><h1>${escapeHTML(name)}</h1><p>${escapeHTML(description)}</p><p>Free preview: up to two tool schemas and two targets. Full report: ${price} USDC on Base with x402. Stripe is optional at CAD $${(stripePrice.amountCents / 100).toFixed(2)} after configuration.</p><h2>Worked example</h2><details><summary>Example input</summary><pre>${escapeHTML(JSON.stringify(example, null, 2))}</pre></details><details open><summary>Example output</summary><pre>${escapeHTML(JSON.stringify(auditToolSchemas(example), null, 2))}</pre></details><p><a href="/example">Example JSON</a> · <a href="/openapi.json">OpenAPI</a> · <a href="/mcp">MCP endpoint</a> · <a href="/payments">Payment methods</a></p><h2>Run a paid report</h2><p>Submit sanitized tool schemas only. Remove secrets and proprietary details before submitting. A paid request occurs only when you choose a payment method.</p><pre>${escapeHTML(command)}</pre><p>Static analysis only. It does not call provider APIs or guarantee runtime acceptance; verify sources and test with the target endpoint and model.</p><p><a href="mailto:jeremy@jeremycarter.ca">Support</a></p></main></html>`);
});

app.post('/v1/stripe-checkout', async c => {
  if (!c.env.STRIPE_SECRET_KEY) return c.json({ error: 'Stripe is not configured.' }, 503, { 'Cache-Control': 'no-store' });
  try {
    const input = auditSchema.parse(await c.req.json());
    auditToolSchemas(input);
    return c.json(await createStripeCheckoutSession({ input, origin: new URL(c.req.url).origin, secretKey: c.env.STRIPE_SECRET_KEY, productName: name }), 200, { 'Cache-Control': 'no-store' });
  } catch (error) { return c.json({ error: error.message }, 400, { 'Cache-Control': 'no-store' }); }
});
app.post('/v1/stripe-result', async c => {
  if (!c.env.STRIPE_SECRET_KEY) return c.json({ error: 'Stripe is not configured.' }, 503, { 'Cache-Control': 'no-store' });
  try {
    const { input, session_id: sessionId } = await c.req.json();
    const result = await retrieveStripePaidReport({ input: auditSchema.parse(input), sessionId, secretKey: c.env.STRIPE_SECRET_KEY, productName: name, run: auditToolSchemas });
    return c.json({ result }, 200, { 'Cache-Control': 'no-store' });
  } catch (error) { return c.json({ error: error.message }, 400, { 'Cache-Control': 'no-store' }); }
});
app.get('/stripe/return', c => c.html('<!doctype html><meta charset="utf-8"><title>Payment complete</title><main><h1>Payment received</h1><p>Return to your API client and POST the original request and returned session ID to <code>/v1/stripe-result</code>.</p></main>', 200, { 'Cache-Control': 'no-store' }));

let merchant;
let pay;
const paymentScheme = new ExactEvmScheme();
const paymentServer = new x402ResourceServer(new HTTPFacilitatorClient({ url: 'https://facilitator.payai.network' })).register(network, paymentScheme);
app.get('/.well-known/x402', async c => {
  const recipient = c.env.PAY_TO;
  if (!/^0x[a-f0-9]{40}$/i.test(recipient ?? '')) return c.json({ error: 'Payment configuration unavailable.' }, 503);
  const terms = await paymentScheme.parsePrice(`$${price}`, network);
  return c.json({ x402Version: 2, name, resources: [{ url: new URL(path, c.req.url).href, method: 'POST', description, network, price_usdc: price, example_url: new URL('/example', c.req.url).href, probe_body: example, accepts: [{ scheme: 'exact', network, payTo: recipient, ...terms }] }] });
});
app.get('/.well-known/paycheck.json', c => {
  const recipient = c.env.PAY_TO;
  if (!/^0x[a-f0-9]{40}$/i.test(recipient ?? '')) return c.json({ error: 'Payment configuration unavailable.' }, 503);
  return c.json({ payTo: [recipient], requests: { [path]: { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: example } }, x402: { network, price, asset: 'USDC' } }, 200, { 'Cache-Control': 'no-store' });
});
app.get('/llms.txt', c => {
  const origin = new URL(c.req.url).origin;
  return c.text(`# ${name}\n\n${description}\n\nFree preview: ${origin}/mcp; up to two tool schemas and two targets.\nFull report API: POST ${origin}${path}; ${price} USDC on Base (eip155:8453) via x402.\nDocs: ${origin}/openapi.json\nPrivacy: requests are processed in memory, not intentionally stored; do not submit secrets or proprietary data.\nManual payments: contact jeremy@jeremycarter.ca before sending.\n`);
});

app.post(path, async (c, next) => {
  const signed = c.req.header('payment-signature');
  if (signed) {
    try { c.set('report', auditToolSchemas(await c.req.json())); }
    catch (error) { return c.json({ error: error.message }, 400); }
  }
  const recipient = c.env.PAY_TO;
  if (!/^0x[a-f0-9]{40}$/i.test(recipient ?? '')) return c.json({ error: 'Payment unavailable' }, 503);
  if (merchant !== recipient) {
    pay = paymentMiddleware({ [`POST ${path}`]: { accepts: { scheme: 'exact', network, payTo: recipient, price: `$${price}` }, description, mimeType: 'application/json', serviceName: name } }, paymentServer);
    merchant = recipient;
  }
  const response = await pay(c, next);
  if (response?.status === 402 && response.headers.has('payment-required')) {
    const headers = new Headers(response.headers);
    headers.set('Content-Type', 'application/json; charset=utf-8');
    headers.set('Cache-Control', 'no-store');
    return new Response(atob(headers.get('payment-required')), { status: 402, headers });
  }
  if (response) return response;
});
app.post(path, c => {
  const report = c.get('report');
  if (!report) return c.json({ error: 'Expected an x402 V2 payment signature.' }, 400);
  const receipt = c.res.headers.get('payment-response');
  if (receipt) {
    try { const value = JSON.parse(atob(receipt)); if (value?.success) console.info(JSON.stringify({ event: 'x402_payment_settled', route: path, amount_usdc: price, transaction: value.transaction })); } catch { /* Do not let receipt logging affect delivery. */ }
  }
  return c.json(report);
});

export default app;
