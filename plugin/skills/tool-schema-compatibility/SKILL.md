---
name: tool-schema-compatibility
description: Use when reviewing MCP tool inputSchema JSON against OpenAI strict mode, Gemini legacy function calling, or basic JSON Schema structure.
---

# Review MCP tool schemas

Use `preview_mcp_tool_schema_compatibility` for a free report on up to two tools and two targets. Supply MCP `tools/list` items with only the tool `name` and `inputSchema` fields.

## Safe input

- Remove API keys, bearer tokens, passwords, personal data, proprietary descriptions and private schemas before submission.
- This service receives supplied JSON only. It does not fetch MCP servers or call provider APIs.
- It does not guarantee that a provider will accept a schema. Endpoint, model, SDK and API versions matter.

## Interpret findings

- Explain the selected provider profile and every error/warning with its source link.
- OpenAI strict-mode errors refer to its documented strict function-calling requirements.
- Gemini legacy profile messages are warnings for potential mapping issues; Gemini's `parametersJsonSchema` uses a different surface and is not interchangeable.
- Structural checks are limited and do not validate the complete JSON Schema specification.
- Recommend checking current official docs and testing against the exact production API.

## Paid full report

The full report costs 0.05 USDC on Base using x402, or CAD $0.50 with Stripe Checkout when Stripe is configured. Only initiate a paid path when the user asks for the full report. Manual BTC/EVM/Interac/PayPal payments are not automatically verified or credited to an API request.
