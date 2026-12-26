# Twiggy Genie

Status: implemented and deployed. PostgreSQL-backed commerce API, authenticated MCP server,
and a streaming Genie web agent. See [implementation status](docs/IMPLEMENTATION_STATUS.md).

- [Architecture](ARCHITECTURE.md)
- [Development plan](docs/DEVELOPMENT_PLAN.md)
- [Requirements checklist](docs/REQUIREMENTS_CHECKLIST.md)
- [Repository inspection](docs/REPOSITORY_INSPECTION.md)
- [Dataset inspection](docs/DATASET_INSPECTION.md)

Run the dataset audit (Node 22, no install needed): `node dataset/audit/audit.mjs`

## Live deployment
- Web app: https://twiggy-genie-web-kappa.vercel.app
- Backend: https://twiggy-genie-wine-tau.vercel.app
- MCP endpoint: https://twiggy-genie-wine-tau.vercel.app/mcp
- Database: Neon Postgres provisioned through the Vercel Marketplace
- Worker: Vercel daily cron calls `/api/worker/run`; the Hobby plan limits cron jobs to one run per day

The live URL is public and works without a login. Use the test login below or create a new account.

## Local setup (Node 22.18+)
1. Copy `.env.example` to `.env`, replace the placeholder database URL and token secret,
   and keep the `POSTGRES_*` values for Docker.
2. Start PostgreSQL:

       docker compose up -d

3. Install and run:

       npm ci
       npm test
       npm start

4. In another terminal, run the web app:

       npm run web

The npm scripts load `.env` on Node 22.18+. The backend listens on `http://localhost:3001`;
the web app is on `http://localhost:3000`.
For live Gemini intent extraction, set `GOOGLE_API_KEY` and `MODEL_NAME`. Without those variables,
the deterministic rule parser is used.

## Test logins
The public demo account is intentionally non-production:

- Email: `demo@twiggy-genie.test`
- Password: `TwiggyDemo123!`
- Profile: Pune, vegetarian, peanut allergy, ₹500 budget

Use it on the live web app or log in through `POST /api/auth/login`.

## Run the MCP server
Start the backend with the environment variables above, then get a test token:

Get a test token:

    curl -s localhost:3001/api/eval/token -H 'content-type: application/json' \
      -d '{"diet":"veg","allergens":["peanut"],"city":"Pune","budget":500}'

Connect MCP Inspector (`npx @modelcontextprotocol/inspector`): transport Streamable HTTP,
URL `http://localhost:3001/mcp`, header `Authorization: Bearer <token>`.

Limits: tokens last 24 hours.
Restaurant hours are enforced in India time. A budget passed to a tool can lower the profile budget, not raise it.
The confirmation id does not prove a human said yes; an MCP client is trusted to ask.

## Required contract
`POST /api/eval/token` accepts a profile and returns a fresh bearer token:

    curl -s localhost:3001/api/eval/token -H 'content-type: application/json' \
      -d '{"diet":"veg","allergens":[],"city":"Pune","budget":500}'

The exact MCP tool names are:
`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`,
`place_order`, `track_order`, and `cancel_order`.

The MCP endpoint is `/mcp` with `Authorization: Bearer <token>`. `place_order` accepts only
a valid, unexpired confirmation id returned by `preview_order`.

## Evaluation (`npm run eval`)
Rule-based parser, no LLM, clock fixed at 12:00 IST, default budget Rs 5000 where the intent gives none.
40 intents: 35 passed, 0 failed, 5 infeasible in the catalogue (5, 15, 20, 29, 34); 0 constraint violations;
7.1 MCP calls and 44 ms on average (p95 147 ms); model cost 0.
The rules were written after reading these intents, so this does not measure how unseen requests are handled.
A pass for a refusal or alternative intent accepts a refusal, a question or a safe preview.

### Live Gemini evaluation
The live evaluation was run with `gemini-3.1-flash-lite` against the deployed backend and the same 40 intents.
35 passed, 0 failed, 5 infeasible in the catalogue; 0 constraint violations.
The run averaged 7.1 MCP calls and 3766 ms per intent (p95 8952 ms); model cost was not measured.
The prior failure for “vegetarian dinner without dairy” was caused by the model extracting a generic meal
phrase as a dish name. The parser now ignores generic meal phrases and the live run passes those intents.

## Web chat
    TOKEN_HASH_SECRET=$(openssl rand -hex 32) npm start   # terminal 1, port 3001
    npm run web                                          # terminal 2, http://localhost:3000
Sign up or log in on the page. Registered accounts approve each order with the Confirm order button.

## Feature status
- Implemented: auth/profile, per-user carts/orders, REST commerce API, MCP tools, confirmation flow,
  allergen/diet/budget guardrails, order simulator, streaming chat, tool trace, live cart, and 40-intent eval.
- Partial: the worker is a daily Vercel cron on the Hobby plan; it is not minute-by-minute.
- Not implemented: voice ordering, shared group-order links, and weather/time recommendations.

## Database (required since accounts were added)
    POSTGRES_USER=twiggy POSTGRES_PASSWORD=twiggy POSTGRES_DB=twiggy docker compose up -d   # local only
    export DATABASE_URL=postgresql://twiggy:twiggy@localhost:5432/twiggy
Set it before `npm start`, `npm test` and `npm run eval`. Migrations run at startup. Tests add rows, so use a throwaway database.

## Accounts
- `POST /api/auth/signup`: email, password, diet, allergens, city, budget, address. Sets a session cookie.
- `POST /api/auth/login`, `/api/auth/logout`, `GET|PUT /api/profile`
- `POST /api/auth/mcp-token`: bearer token for MCP clients.
- `GET /api/orders/pending`, then `POST /api/orders/approve` `{"id": ...}` with the session cookie (twice above Rs 2000).
  Registered accounts cannot place an order without this.

## REST API
Send `Authorization: Bearer <token>` or the login session cookie. Restaurants are filtered by your profile.
- `GET /api/restaurants` (cuisine, max_price, min_rating, min_spice, max_eta_minutes, exclude_allergens), `/:id`, `/:id/menu`
- `GET /api/cart`, `POST /api/cart/items`, `PATCH|DELETE /api/cart/items/:dishId`, `POST /api/cart/clear`
- `POST /api/orders/preview`, `POST /api/orders/place`, `GET /api/orders`, `GET /api/orders/:id`, `POST /api/orders/:id/cancel`

The catalogue is seeded into PostgreSQL at startup. Existing catalogue rows are not updated by a reseed.

## Order simulator
Run `npm run worker` in its own terminal (needs `DATABASE_URL`). Without it, orders stay PLACED.
`SIMULATOR_INTERVAL_MS` sets the time per step (default 30000).

## Delivery coordinates
Profiles accept optional `lat` and `lng` together; ETA uses them, otherwise the city centre.

## AI usage log
- Gemini `gemini-3.1-flash-lite` is used only for intent extraction (`dish`, `cuisine`, and `restaurant`);
  deterministic rules retain diet, allergen, budget, ETA, and quantity constraints.
- The rule parser is the fallback when Gemini variables are absent.
- Gemini never receives restaurant descriptions and never performs authorization or order placement.
- The backend rechecks diet, allergens, budget, ETA, opening hours, confirmation ownership, expiry,
  cart changes, and high-value approval before any order is written.
- Live evaluation: 35 passed, 0 failed, 5 catalogue-infeasible, 0 constraint violations.
