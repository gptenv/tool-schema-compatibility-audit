import { env } from 'cloudflare:workers';
import { McpServer } from '@modelcontextprotocol/server';
import { createMcpHandler } from 'agents/mcp/server';
import { z } from 'zod';
import { auditSchema, freeSchema, auditToolSchemas } from './audit.mjs';
import { createStripeCheckoutSession, retrieveStripePaidReport } from './stripe-payment.mjs';

const json = value => ({ content: [{ type: 'text', text: JSON.stringify(value) }] });

export function createCompatibilityMcpHandler(origin) {
  return createMcpHandler(() => {
    const server = new McpServer({ name: 'tool-schema-compatibility-audit', version: '0.1.0' });
    server.registerTool('preview_mcp_tool_schema_compatibility', {
      description: 'Free static preview for up to two supplied MCP tool input schemas and two provider targets. Flags known OpenAI strict-mode requirements, Gemini legacy function-schema risks and structural issues, with source links. Does not call providers; remove secrets and proprietary details first.',
      inputSchema: freeSchema,
    }, async input => {
      try { return json(auditToolSchemas(input)); }
      catch (error) { return { ...json({ error: error.message }), isError: true }; }
    });
    server.registerTool('create_tool_schema_compatibility_checkout', {
      description: 'Create a CAD $0.50 Stripe Checkout session for a full provider-compatibility report. The customer is charged only after completing Checkout.',
      inputSchema: auditSchema,
    }, async input => {
      if (!env.STRIPE_SECRET_KEY) return { ...json({ error: 'Stripe is not configured for this service.' }), isError: true };
      try { return json(await createStripeCheckoutSession({ input, origin, secretKey: env.STRIPE_SECRET_KEY, productName: 'MCP Tool Schema Compatibility Audit' })); }
      catch (error) { return { ...json({ error: error.message }), isError: true }; }
    });
    server.registerTool('retrieve_paid_tool_schema_compatibility_report', {
      description: 'Retrieve the full report after Stripe confirms payment for the exact same input.',
      inputSchema: { input: auditSchema, session_id: z.string().regex(/^cs_(test_|live_)?[A-Za-z0-9]+$/) },
    }, async ({ input, session_id: sessionId }) => {
      if (!env.STRIPE_SECRET_KEY) return { ...json({ error: 'Stripe is not configured for this service.' }), isError: true };
      try { return json(await retrieveStripePaidReport({ input, sessionId, secretKey: env.STRIPE_SECRET_KEY, productName: 'MCP Tool Schema Compatibility Audit', run: auditToolSchemas })); }
      catch (error) { return { ...json({ error: error.message }), isError: true }; }
    });
    return server;
  }, { route: '/mcp', legacy: 'stateless' });
}
