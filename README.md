# MCP Tool Schema Compatibility Audit

Static, privacy-minded checks for MCP tool `inputSchema` portability across selected model API schema profiles. The service highlights documented OpenAI Responses strict-mode requirements, risks in Gemini's legacy function-calling Schema profile, and basic structural problems. It returns provider-source links and field-level remediation suggestions.

This is a static compatibility review, not a runtime guarantee. It does not call OpenAI, Google, Anthropic, or MCP servers. Provider behavior can depend on endpoint, model, SDK and API version. Verify cited documentation and test schemas against the exact target before production. Do not submit credentials, private tool schemas or other confidential material.

## Try it free

The public MCP endpoint gives a free preview for up to two tool schemas and two target profiles:

```json
{
  "mcpServers": {
    "schema-audit": {
      "type": "streamable-http",
      "url": "https://tool-schema-compatibility-audit.defcronyke.workers.dev/mcp"
    }
  }
}
```

Or inspect [`/example`](https://tool-schema-compatibility-audit.defcronyke.workers.dev/example), [`/openapi.json`](https://tool-schema-compatibility-audit.defcronyke.workers.dev/openapi.json) and [`/payments`](https://tool-schema-compatibility-audit.defcronyke.workers.dev/payments).

## Paid full report

The API accepts up to 100 MCP tool schemas and three profiles. A full report costs 0.05 USDC on Base through x402. Optional Stripe Checkout is CAD $0.50 per report when the operator has configured `STRIPE_SECRET_KEY`; it is currently not configured. User-provided EVM, Bitcoin, Interac and PayPal destinations are shown for manual payment arrangements, which are not automatically matched to or credited for API calls.

## Profiles

- `openai_responses_strict`: verifies documented object closure and required-property rules for OpenAI strict mode.
- `gemini_legacy_function_calling`: flags selected keywords and schema shapes that may not map cleanly to Google's legacy Schema object. Warnings require testing; they are not asserted rejections.
- `json_schema_structure`: checks selected structural issues such as non-object roots and undeclared required fields.

The `Gemini parametersJsonSchema` surface has different support from the legacy schema profile and is not treated as equivalent here.

## Run locally

```sh
npm ci
npm test
npm run build
npm run dev
```

## Deploy

```sh
npx wrangler deploy
```

Set Stripe credentials with `npx wrangler secret put STRIPE_SECRET_KEY` only after the Stripe account connection is reauthorized and the intended account and live/test mode are confirmed. The worker uses the configured `PAY_TO` address for Base x402.

## License

MIT. See [LICENSE](LICENSE).
