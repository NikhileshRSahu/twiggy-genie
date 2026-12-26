# Development plan

Each phase ends with tests run, changed files listed, gaps reported, and a stop for review.

| Phase | Scope | Exit evidence |
|-------|-------|---------------|
| 0 | Inspection and planning | Audit script passes |
| 1 | Workspaces, TypeScript, lint, config validation, CI, version pins | Typecheck and smoke test pass |
| 2 | Drizzle schema, migrations, idempotent seed keeping dataset ids | Integration tests on real PostgreSQL |
| 3 | Safety policy, search, menus, opening hours, ETA | Unit tests incl. overnight and allergen cases |
| 4 | Cart, preview, confirmation, orders, cancel, tracking, simulator | Concurrency, replay, stale and >2000 tests |
| 5 | Signup, login, profiles, addresses, `/api/eval/token` | Isolation and auth tests |
| 6 | MCP server with 8 tools | Inspector run; client integration tests |
| 7 | LangGraph agent, model adapter, memory, streaming | Fake-model tests; live Gemini run by you |
| 8 | Web app and approval UI | Playwright tests |
| 9 | 40 intents plus adversarial suite, metrics | Generated report in `eval/report` |
| 10 | Security review, Docker images, remote deployment over HTTPS | External client connects to deployed `/mcp` |

Tests accompany the phase that adds the feature; they are not deferred to Phase 9.

## Decisions needed before Phase 2
1. Confirmation model: A, B or C (see ARCHITECTURE.md).
2. Empty allergen list: treat as "none declared" (recommended, with a disclaimer) or exclude for users with allergies.
3. Budget: hard per-order cap (recommended) or a default the user may override for one order.
4. Opening hours during evaluation: enforce real IST time (recommended) or allow a configured clock.
5. The competition brief: the dataset README mentions milestone "M6", which suggests criteria not supplied here.

## Decisions needed later
- Hosting target for the remote MCP server (before Phase 10).
- Gemini model id (before Phase 7).
