# Market research

## Problem signal

Multiple public reports describe provider-specific schema failures when MCP tool definitions are forwarded into model APIs. Recent examples include Gemini rejecting `additionalProperties` in a function declaration, Gemini rejecting `$defs` references, and OpenAI Codex exposing `$defs`/`$ref` tool schemas incorrectly. OpenAI's current function-calling guide documents strict-mode requirements around `additionalProperties:false` and marking every property required. These are concrete integration problems across a growing tool ecosystem.

Sources checked 2026-12-07:

- [OpenAI function calling guide](https://developers.openai.com/api/docs/guides/function-calling)
- [Gemini function-calling schema issue: `additionalProperties`](https://discuss.ai.google.dev/t/function-call-tool-with-additionalproperties-in-parameters-json-schema-fail-with-malformed-function-call/119910)
- [Gemini tool schema issue: `$defs` references](https://github.com/google-gemini/gemini-cli/issues/13326)
- [OpenAI Codex issue: `$defs`/`$ref` in MCP tool schemas](https://github.com/openai/codex/issues/13746)
- [Promptfoo issue: Gemini provider rejects `additionalProperties`](https://github.com/promptfoo/promptfoo/issues/6902)

## Product gap and limits

The idea is a small static report that compares supplied MCP schemas against named provider profiles and gives linked, field-level fixes. Existing `mcp-tool-choice-audit`, `mcp-oauth-metadata-linter` and `mcp-config-portability-auditor` in this org do not perform this provider schema profile check. Searches found issue threads and provider SDK transformations, but did not validate willingness to pay or prove that no competitor exists. The service explicitly limits findings to known checks and source-backed warnings; APIs and support rules change often.

## Pricing hypothesis

An unmetered free preview for two tools and two profiles should make evaluation possible within the existing Workers subscription. The full 100-tool, three-profile report is priced at 0.05 USDC on Base; optional Stripe is 0.50 CAD per report when configured. Pricing and conversion are hypotheses, not market validation. No third-party inference or storage is required.
