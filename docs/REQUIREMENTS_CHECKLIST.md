# Requirements checklist

Nothing below is implemented. Tick a box only when a test proves it.

## Authentication

- [ ] Signup and login (Phase 5)
- [ ] User profiles (Phase 5)
- [ ] Delivery addresses (Phase 5)
- [ ] Diet and allergens (Phase 5)
- [ ] Budget (Phase 5)
- [ ] POST /api/eval/token: exact request/response, fresh user every call (Phase 5)

## Commerce

- [ ] Restaurants and menus (Phase 3)
- [ ] Search and filters (Phase 3)
- [ ] ETA from prep and travel time (Phase 3)
- [ ] Closed and out-of-hours restaurants take no orders (Phase 3)
- [ ] Cart (Phase 4)
- [ ] Preview (Phase 4)
- [ ] Orders, idempotent (Phase 4)
- [ ] Cancellation with allowed states defined (Phase 4)
- [ ] Tracking (Phase 4)
- [ ] Order status simulator (Phase 4)

## MCP

- [ ] Streamable HTTP at /mcp (Phase 6)
- [ ] Bearer authentication (Phase 6)
- [ ] search_restaurants (Phase 6)
- [ ] get_menu (Phase 6)
- [ ] add_to_cart (Phase 6)
- [ ] view_cart (Phase 6)
- [ ] preview_order (Phase 6)
- [ ] place_order (Phase 6)
- [ ] track_order (Phase 6)
- [ ] cancel_order (Phase 6)
- [ ] Input and output schemas on all tools (Phase 6)
- [ ] External client compatibility (Phase 6)

## Genie

- [ ] Intent extraction (Phase 7)
- [ ] Multi-turn conversations (Phase 7)
- [ ] Memory (Phase 7)
- [ ] Clarification (Phase 7)
- [ ] Tool execution through a real MCP client (Phase 7)
- [ ] Order confirmation UI (Phase 8)
- [ ] Streaming (Phase 7)

## Security (non-negotiable rules)

- [ ] 1. LLM never authorizes orders (Phase 4)
- [ ] 2. Diet enforced in backend (Phase 3)
- [ ] 3. Allergens enforced in backend (Phase 3)
- [ ] 4. Descriptions treated as untrusted (Phase 3)
- [ ] 5. No order without valid confirmation ID (Phase 4)
- [ ] 6. Cart preview and explicit approval (Phase 8)
- [ ] 7. Extra approval above Rs 2,000 (Phase 4)
- [ ] 8. No cross-user access (Phase 5)
- [ ] 9. No duplicate orders or stale confirmations (Phase 4)
- [ ] 10. No fabricated data or results (Phase 9)
- [ ] Budget protection (Phase 3)
- [ ] Secrets never logged or committed (Phase 1)
- [ ] Rate limiting (Phase 5)

## Evaluation

- [ ] 40 sample intents (README minimum: 25 end to end) (Phase 9)
- [ ] Additional adversarial tests (Phase 9)
- [ ] Tool-call metrics (Phase 9)
- [ ] Latency (Phase 9)
- [ ] Model cost (Phase 9)
- [ ] Task success (Phase 9)
