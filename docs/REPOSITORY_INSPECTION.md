# Repository inspection (2026-12-25)

## Input
One file: `twiggy_genie_v1.zip`
(SHA-256 `c05d33d4d9099778d618b759b38c6c995690047e83b50cb12ba56ad35ce5c68f`) with six dataset files.

There is no existing repository: no package.json, dependencies, TypeScript config, frontend, backend,
database config, authentication, environment files, API endpoints, tests or Git configuration.
Nothing existing was modified or deleted.

## Tools in the build sandbox (not your machine)
| Tool | Result |
|------|--------|
| Node.js | v22.24.0 |
| npm | 10.9.9 |
| Git | 2.43.0, no user config seen |
| PostgreSQL | Not installed; apt offers 16 (not installed or tested) |
| Docker | Not installed; Docker registry unreachable |
| Network | npm registry reachable; Gemini API not reachable |

## npm registry versions on 2026-12-25 (not installed or tested together)
| Package | Version |
|---------|---------|
| next / react | 16.5.3 / 19.3.1 |
| typescript | 7.1.2 |
| fastify | 5.12.10 |
| drizzle-orm / drizzle-kit / pg | 0.45.4 / 0.31.11 / 8.23.1 |
| zod | 4.6.7 |
| @langchain/langgraph / checkpoint-postgres / google-genai | 1.8.2 / 1.2.0 / 2.3.12 |
| @modelcontextprotocol/server / client | 2.6.0 / 2.6.0 |
| @modelcontextprotocol/inspector | 2.20.0 (needs Node ^22.23.4, ^24.22.1 or >=26.12.1) |
| vitest / @playwright/test | 5.1.2 / 1.66.1 |
| argon2 / pino / tsx | 0.45.3 / 10.4.0 / 4.23.16 |

Some releases are only days old. Phase 1 will pin versions at least two weeks old where possible.
