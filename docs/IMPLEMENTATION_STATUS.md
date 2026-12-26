# Implementation status

## Verified by tests
Policy engine; `/api/eval/token`; bearer auth on `/mcp`; eight tools listed; through the SDK client:
search, menu, add, view, preview, place, reuse and cross-user rejection, track, cancel.

## Implemented, not verified
Simulator (in-process timer), rate limit, token expiry, quantity "set"/remove, cart replacement,
high-value flow over MCP, injection resistance (descriptions are never returned; no test yet).

## Not implemented
PostgreSQL/Drizzle, signup/login/profile, REST commerce API, persistent worker, Genie agent, web app,
intent evaluation (M6), Docker images, deployment, TypeScript type check.

## Blocked here
Live Gemini calls, Docker.

## Added: Genie agent and evaluation
Verified: rule-based agent over the real MCP client on 40 intents; confirm-before-order unit test.
Not verified: Gemini parser. Not done: LangGraph, conversation memory beyond the current cart, dish swapping,
streaming, web chat page.

## Added: web chat
Verified: `next build` type check; through the Next.js server: page load, streamed tool calls, preview,
confirm, track, cancel, bad token rejected. Not verified: rendering or clicks in a browser.
Missing: login, address, cart edit buttons, order history, live status push, conversation list.

## Added: PostgreSQL and accounts (supersedes "in-memory" and "missing login" above)
Verified on PostgreSQL 16: migration, signup, login, bad password, preview surviving a restart,
web approval required, MCP token cannot approve, one order from two concurrent calls.
Not verified: logout, profile update, rate limits, Docker Compose.
Missing: catalogue tables and seed (still read from JSON), address coordinates (city centre used),
MCP token revocation, account screens in the web app.

## Added: catalogue seed and REST API (supersedes "read from JSON" above)
Verified: 120 restaurants, 3000 dishes, 875 unknown-allergen and 430 spice-0 rows after two seeds;
search, menu, cart add/set/remove, preview, place, list, track, cancel, rejected extra price field.
Not verified: clear cart, cookie-authenticated REST calls.
Differs from the spec: source ids are primary keys; allergens are an array column, not a join table.

## Added: multi-turn edits (rule-based)
Verified over MCP: make it two, swap for something less spicy (user picks from up to three), show cart, remove.
Limits: fixed phrasings only; a new dish request replaces the cart without asking (spec requires asking);
chat memory is lost on restart.

## Added: account screens and cart guard (supersedes missing-screen notes above)
Verified: asks before replacing a cart; web build; through the Next.js server with HTTP calls: signup,
token, preview, refusal without approval, approve, order placed, order list, profile read.
Not verified: clicking through the screens in a browser.

## Added: guardrail tests and Docker files
Fixed: replacing or clearing the cart dropped allergies stated in a request.
Verified over MCP: 8 injected restaurants (no description or injected address in outputs), second approval
above Rs 2000, allergy kept after cart replacement. Not verified: Docker images and Compose (YAML parses only).
The simulator runs inside the backend process, not as a separate worker.

## Added: LangGraph and saved chat memory (supersedes "lost on restart" above)
Verified: pending order and last order survive a restart; multi-turn and evaluation results unchanged.
Design: a one-node graph per turn with PostgresSaver, one thread per user.
Limits: the screen does not reload old messages; no conversation list; checkpoints are never pruned;
the checkpoint holds the pending confirmation id in plain text (expires after 5 minutes).

## Added: separate worker and delivery coordinates (supersedes "in-process simulator" above)
Verified: due orders advance one step, concurrent ticks do not double-step, cancelled orders stay; worker starts.
Not verified: ETA with custom coordinates (no test); coordinate fields in a browser; worker under Docker.
