# Implementation status

## Verified

- PostgreSQL migrations, seed, repeatability, and 120 restaurants / 3,000 dishes.
- Signup, login, profile updates, session cookies, bearer tokens, and per-user isolation.
- REST search, menus, carts, preview, place, list, track, cancel, and validation.
- Streamable HTTP MCP server with eight typed tools and real MCP client compatibility.
- Confirmation-bound ordering, replay protection, expiry, cart-change rejection, and high-value approval.
- Backend diet, allergen, budget, ETA, open-hours, and unknown-allergen enforcement.
- Rule-based and Gemini parsers, multi-turn edits, Postgres checkpoint memory, and streaming web chat.
- 40-intent evaluation script with task success, constraint violations, tool calls, latency, and cost.
- Unit and integration tests, web build, npm audit, MCP Inspector, and browser walkthrough.
- Public GitHub repository and HTTPS Vercel deployments.

## Current limits

- The Vercel Hobby plan permits only one cron run per day for the order-status worker.
- The live Gemini result uses `gemini-3.1-flash-lite`; model cost is not measured.
- The web chat does not yet reload old messages or provide a conversation list.
- Voice ordering, shared group links, and weather/time suggestions are not implemented.
