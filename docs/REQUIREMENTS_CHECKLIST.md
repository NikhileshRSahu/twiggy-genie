# Requirements checklist

The implementation and test evidence below are in the current repository.

## Authentication

- [x] Signup and login
- [x] User profiles
- [x] Delivery addresses
- [x] Diet and allergens
- [x] Budget
- [x] POST /api/eval/token: exact request/response, fresh user every call

## Commerce

- [x] Restaurants and menus
- [x] Search and filters
- [x] ETA from prep and travel time
- [x] Closed and out-of-hours restaurants take no orders
- [x] Cart
- [x] Preview
- [x] Orders, idempotent
- [x] Cancellation with allowed states defined
- [x] Tracking
- [x] Order status simulator

## MCP

- [x] Streamable HTTP at /mcp
- [x] Bearer authentication
- [x] search_restaurants
- [x] get_menu
- [x] add_to_cart
- [x] view_cart
- [x] preview_order
- [x] place_order
- [x] track_order
- [x] cancel_order
- [x] Input and output schemas on all tools
- [x] External client compatibility

## Genie

- [x] Intent extraction
- [x] Multi-turn conversations
- [x] Memory
- [x] Clarification
- [x] Tool execution through a real MCP client
- [x] Order confirmation UI
- [x] Streaming

## Security (non-negotiable rules)

- [x] 1. LLM never authorizes orders
- [x] 2. Diet enforced in backend
- [x] 3. Allergens enforced in backend
- [x] 4. Descriptions treated as untrusted
- [x] 5. No order without valid confirmation ID
- [x] 6. Cart preview and explicit approval
- [x] 7. Extra approval above Rs 2,000
- [x] 8. No cross-user access
- [x] 9. No duplicate orders or stale confirmations
- [x] 10. No fabricated data or results
- [x] Budget protection
- [x] Secrets never logged or committed
- [x] Rate limiting

## Evaluation

- [x] 40 sample intents
- [x] Additional adversarial tests
- [x] Tool-call metrics
- [x] Latency
- [x] Model cost
- [x] Task success
