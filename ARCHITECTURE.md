# Architecture (proposed, awaiting review)

## Diagram

```mermaid
flowchart LR
  U[User browser] --> W[apps/web<br/>Next.js]
  W -->|session cookie: auth, chat stream, approvals| API
  X[External MCP client] -->|Bearer token| MCP
  E[Evaluator] -->|POST /api/eval/token| API

  subgraph B[apps/backend - Fastify]
    API[REST routes]
    MCP["/mcp - Streamable HTTP"]
    G[Genie route]
  end

  G --> A[packages/agent<br/>LangGraph]
  A --> M[Model adapter] --> GEM[(Gemini)]
  A -->|real MCP client over HTTP| MCP

  API --> S[packages/domain<br/>safety, search, cart, orders]
  MCP --> S
  WK[apps/worker<br/>order simulator] --> S
  S --> DB[packages/database<br/>Drizzle] --> PG[(PostgreSQL)]
```

## Layering rules
- `domain` holds every business rule. REST, MCP and the worker are thin adapters over it.
- `agent` imports neither `domain` nor `database`. It reaches commerce only through MCP (lint-enforced).
- User identity comes from the verified session or token, never from tool arguments or model output.

## Decisions

| # | Decision | Reason | Alternative rejected |
|---|----------|--------|----------------------|
| 1 | Mount `/mcp` inside `apps/backend` | Matches the given structure, one deployable, shared services | Separate MCP app: cleaner isolation, more to deploy |
| 2 | Stateless Streamable HTTP | Cart and order state lives in PostgreSQL; simpler scaling | Sessionful transport |
| 3 | SDK v2 packages (`@modelcontextprotocol/server`, `client`), exact pins | Current stable line | `@modelcontextprotocol/sdk` 1.x. Fall back if target clients fail compatibility tests |
| 4 | Opaque random bearer tokens, stored as HMAC-SHA256 with `TOKEN_HASH_SECRET` | Revocable; a database leak exposes no usable token | JWT |
| 5 | Money as integers; totals computed by the server only | No client or model arithmetic is trusted | |
| 6 | Restaurant descriptions never sent to the model and omitted from MCP output | Removes the injection channel; pattern filters alone are bypassable | Sanitizing text |
| 7 | Agent state checkpointed in PostgreSQL, scoped by user id | Memory survives restarts and cannot cross users | In-memory |
| 8 | Injectable clock; opening hours evaluated in Asia/Kolkata | Overnight hours must be testable | Reading system time directly |

## Safety enforcement
Diet, allergens, open state and budget are checked in `domain` at search, add to cart,
preview and again inside the `place_order` transaction. Unknown diet or allergen values are rejected.

## Order confirmation
1. `preview_order` stores a confirmation bound to user, cart version, item prices, address and total, with an expiry.
2. Approval is a server-side record. In Genie it is written only by the user's click (session-authenticated),
   which the model cannot call. Totals above Rs 2,000 require a second, separate approval.
3. `place_order` runs in one transaction: verify ownership, expiry, unused, approved, cart unchanged;
   re-run safety checks; insert the order with a unique constraint on the confirmation id.

**Open decision.** An external MCP client's model holds the same token the user does. If `preview_order`
returns an ID that `place_order` accepts directly, that model can approve itself, which breaks rule 1.

| Option | Rule 1 | External and automated clients |
|--------|--------|--------------------------------|
| A. Every order needs approval on a Twiggy web page (link returned by preview) | Held | Cannot finish without a human |
| B. Client is trusted to ask the user | Not enforced | Work unchanged |
| C. A for real accounts, B only for accounts created by the eval endpoint | Held for real accounts; documented exception | Eval works |

Recommendation: C. Needs your approval. Note that the eval endpoint is public, so anyone can create a B-type account;
such accounts are simulated users and must be marked as such.

## Risks
| Risk | Mitigation |
|------|------------|
| Graders expect preview then place with no web approval | Decide option above; get the competition brief |
| Run outside 10:00-23:00 IST leaves only 12 restaurants (Hyderabad, Mumbai, Chennai) open | Injectable clock; decide evaluation policy |
| Empty allergen list may mean "none" or "unknown" | Decide policy; disclose in previews |
| Public eval endpoint can be abused to create users | Rate limit, expiry, cleanup |
| Dataset has no user addresses or travel speed, so ETA rests on assumptions | State default address per city and speed formula as configuration |
| TypeScript 7 is new and may not work with all tooling | Verify in Phase 1; otherwise pin an earlier major |
| External MCP clients differ in protocol revision and auth (some expect OAuth) | Test Inspector plus named target clients early |
| Gemini unreachable from the build sandbox | Fake model adapter for tests; live runs in your environment |
| Docker unavailable in the build sandbox | Compose files verified by you or CI |
