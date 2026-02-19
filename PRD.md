# ERC-8004 MCP Server — Product Requirements Document

## 1. Overview

### What It Is

The ERC-8004 MCP Server is a [Model Context Protocol](https://modelcontextprotocol.io/) (MCP) server that gives AI assistants real-time access to the on-chain registries of AI agents registered under [ERC-8004](https://eips.ethereum.org/EIPS/eip-8004). It queries The Graph subgraphs indexing ERC-8004 smart contracts across multiple chains and exposes the data as MCP Tools, Resources, and Prompts. The server covers all three ERC-8004 registries: Identity, Reputation, and Validation.

### Who It's For

- **AI assistants** (Claude Desktop, Cursor, custom MCP clients) that need to discover, inspect, evaluate, and verify on-chain AI agents.
- **Developers** building applications on top of the ERC-8004 agent registry.
- **Researchers** analyzing the ecosystem of registered AI agents, their reputation, and engagement metrics.
- **AI agents** that need to evaluate counterparty trustworthiness before transacting (agent-to-agent workflows).

### Problem It Solves

ERC-8004 agent data lives on-chain across 16+ networks (Ethereum mainnet, Polygon, Base, Arbitrum, BNB Chain, Celo, Monad, and others) and in IPFS. Querying it requires GraphQL knowledge, multi-chain RPC configuration, IPFS gateway management, and data normalization across three registries (Identity, Reputation, Validation). This server abstracts all of that behind structured MCP primitives — Tools for actions, Resources for read-only context, and Prompts for reusable AI workflows — returning both human-readable markdown and machine-parseable structured output.

---

## 2. Architecture

### High-Level Data Flow

```text
┌─────────────────┐       MCP Protocol        ┌──────────────────────┐
│  AI Assistant    │ ◄───── (stdio or HTTP) ──►│  ERC-8004 MCP Server │
│  (Claude, etc.)  │                            └──────────┬───────────┘
└─────────────────┘                                        │
                                                           ├── OAuth 2.1 ──► Client Authentication
                                                           │
                                                           ├── GraphQL ──► The Graph Subgraphs
                                                           │               (Multi-chain, ERC-8004)
                                                           │
                                                           ├── HTTP/IPFS ► IPFS Gateways
                                                           │               (ipfs.io, cloudflare, dweb.link, pinata)
                                                           │
                                                           ├── Cache ────► L1: LRU (in-process)
                                                           │               L2: Redis (optional, multi-instance)
                                                           │
                                                           └── Circuit ──► Breakers per external dependency
                                                                           (opossum)
```

### MCP Primitives

The server exposes all three MCP primitive types:

| Primitive | Purpose | Examples |
|-----------|---------|---------|
| **Tools** | Actions with side effects or computed results | `erc8004_search_agents`, `erc8004_get_agent`, `erc8004_evaluate_agent_trust` |
| **Resources** | Read-only data for LLM context (subscribable) | Agent profiles, registry statistics, chain configurations |
| **Prompts** | Reusable templates for LLM interactions | "Evaluate this agent's trustworthiness", "Compare agents by reputation" |

### Dual Transport

| Mode | Entry Point | Transport | Use Case |
|------|-------------|-----------|----------|
| **Stdio** | `src/index.ts` | `StdioServerTransport` | Claude Desktop, Cursor, local CLI tools |
| **HTTP** | `src/http.ts` | `StreamableHTTPServerTransport` (Express) | Remote clients, web apps, multi-session |

HTTP mode supports both stateful (with `sessionIdGenerator`) and stateless modes for horizontal scaling.

### External Integrations

| Service | Purpose | Details |
|---------|---------|---------|
| **The Graph** | On-chain data | Dedicated ERC-8004 subgraphs across multiple chains via The Graph Gateway |
| **IPFS** | Off-chain metadata | Multi-gateway racing (ipfs.io, cloudflare-ipfs.com, dweb.link, gateway.pinata.cloud) |
| **Redis** | L2 cache (optional) | For multi-instance deployments |

---

## 3. Tools (API Surface)

The server registers MCP tools prefixed with `erc8004_` to avoid collision when multiple MCP servers run simultaneously. All tools return both human-readable `content` (formatted markdown) and machine-parseable `structuredContent` (JSON). On error, responses include `isError: true`. All tools are annotated with `readOnly: true` since none modify on-chain state.

### 3.1 `erc8004_search_agents`

Search for ERC-8004 registered AI agents by name. Supports optional protocol filtering (MCP or A2A).

| Parameter | Type | Required | Default | Constraints | Description |
|-----------|------|----------|---------|-------------|-------------|
| `query` | `string` | Yes | — | — | Search query to match against agent names (case-insensitive) |
| `protocol` | `"mcp" \| "a2a"` | No | — | — | Filter by protocol support |
| `chain` | `string` | No | — | Valid chain ID | Filter by chain (e.g., `"1"` for mainnet, `"137"` for Polygon) |
| `limit` | `number` | No | `20` | int, 1–100 | Maximum number of results to return |

**Response format:** List of matching agents, each showing name, ID, chain, owner (truncated), protocols, feedback count, active status, and description (truncated to 120 chars).

**GraphQL queries used:** `SearchAgents`, `SearchAgentsMCP`, `SearchAgentsA2A` — all filter by `name_contains_nocase` and sort by `createdAt desc`.

---

### 3.2 `erc8004_list_agents`

Browse ERC-8004 registered AI agents with pagination and sorting. Supports protocol and chain filtering.

| Parameter | Type | Required | Default | Constraints | Description |
|-----------|------|----------|---------|-------------|-------------|
| `page` | `number` | No | `1` | int, min 1 | Page number (1-based) |
| `pageSize` | `number` | No | `20` | int, 1–100 | Number of agents per page |
| `sortBy` | `enum` | No | `"createdAt"` | `createdAt`, `updatedAt`, `totalFeedback`, `lastActivity` | Field to sort by |
| `sortDirection` | `enum` | No | `"desc"` | `asc`, `desc` | Sort direction |
| `protocol` | `"mcp" \| "a2a"` | No | — | — | Filter by protocol support |
| `chain` | `string` | No | — | Valid chain ID | Filter by chain |

**Response format:** Paginated list with header showing page number, sort field, and direction. Each agent shows name, ID, chain, owner (truncated), protocols, feedback count, and description (truncated to 100 chars). Includes "next page" hint when results fill the page.

**GraphQL queries used:** `GetAgents`, `GetAgentsMCP`, `GetAgentsA2A` — parameterized with `first`, `skip`, `orderBy`, `orderDirection`.

---

### 3.3 `erc8004_get_agent`

Get full details for a specific ERC-8004 agent by ID, including contract state, services, metadata, statistics, and recent feedback.

| Parameter | Type | Required | Default | Constraints | Description |
|-----------|------|----------|---------|-------------|-------------|
| `agentId` | `string` | Yes | — | — | The agent's subgraph entity ID (e.g., `"1:1213"` for mainnet, `"11155111:1213"` for Sepolia) |

**Response format:** Full markdown document with sections:
- **Contract State** — agentId, chainId, owner, operators, agentURI, active status
- **Description** — Full description text
- **Services** — MCP endpoint (version, tools, prompts, resources) and/or A2A endpoint (version, skills)
- **Identity** — ENS, DID (if set)
- **Trust & Payments** — Supported trusts (reputation, crypto-economic, tee-attestation), x402 payment support
- **Statistics** — Total feedback, average scores, validations
- **Timestamps** — Created, updated, last activity (absolute + relative)
- **Recent Feedback (preview)** — Last 3 feedback entries with scores, tags, and review text (truncated to 150 chars). Directs to `erc8004_get_agent_feedback` for full list.

**GraphQL query used:** `GetAgentWithFeedback` — fetches agent (full fields), feedback (first 5, non-revoked), and agentStats in a single query.

---

### 3.4 `erc8004_get_agent_feedback`

Get all feedback and reviews for an ERC-8004 agent, including scores, tags, review text, and MCP/A2A context.

| Parameter | Type | Required | Default | Constraints | Description |
|-----------|------|----------|---------|-------------|-------------|
| `agentId` | `string` | Yes | — | — | The agent's subgraph entity ID |
| `limit` | `number` | No | `50` | int, 1–100 | Maximum number of feedback entries to return |

**Response format:** Numbered feedback entries, each showing:
- Score (raw value), client address (full), date (absolute + relative)
- Tags (tag1, tag2 if present)
- Feedback file content: review text, MCP tool/prompt/resource context, A2A skills/contextId/taskId

**GraphQL query used:** `GetAgentWithFeedback` — fetches up to `limit` non-revoked feedback entries ordered by `createdAt desc`.

---

### 3.5 `erc8004_get_agent_stats`

Get engagement metrics, score breakdown, feedback tag analysis, and score distribution for an ERC-8004 agent.

| Parameter | Type | Required | Default | Constraints | Description |
|-----------|------|----------|---------|-------------|-------------|
| `agentId` | `string` | Yes | — | — | The agent's subgraph entity ID |

**Response format:** Markdown document with sections:
- **Engagement Metrics** — Total feedback, total validations, completed validations, last activity
- **Score Metrics** — Average feedback score (formatted as X.X/5.0), average validation score
- **Feedback Tag Analysis** — Tags sorted by frequency with occurrence counts
- **Score Distribution** — Visual histogram using `█` bar characters, bucketed 1–5 stars (raw scores 0–500 mapped to 1–5), with computed average

**GraphQL query used:** `GetAgentWithFeedback` — fetches up to 100 feedback entries for local analysis, plus subgraph `agentStats`.

---

### 3.6 `erc8004_get_agent_metadata`

Get the full on-chain and off-chain metadata for an ERC-8004 agent. Fetches the IPFS registration file and returns all extended attributes.

| Parameter | Type | Required | Default | Constraints | Description |
|-----------|------|----------|---------|-------------|-------------|
| `agentId` | `string` | Yes | — | — | The agent's subgraph entity ID |

**Response format:** Two-section document:
- **On-Chain Metadata (Subgraph)** — All `AgentRegistrationFile` fields: name, description, image, active status, x402 support, trusts, MCP endpoint/version/tools/prompts/resources, A2A endpoint/version/skills, ENS, DID
- **Off-Chain Metadata (IPFS)** — Fetched from the agent's `agentURI`. Metadata is flattened into key-value pairs, grouped by prefix (e.g., `[CERT]`, `[FITNESS]`, `[MODEL]`, `[SOCIAL]`, `[PRICING]`). Long values truncated to 200 chars.

**External call:** Fetches the agent's `agentURI` via IPFS multi-gateway racing with SSRF protections (see Section 10).

---

### 3.7 `erc8004_get_reputation_summary`

Get the aggregated reputation summary for an ERC-8004 agent from the Reputation Registry.

| Parameter | Type | Required | Default | Constraints | Description |
|-----------|------|----------|---------|-------------|-------------|
| `agentId` | `string` | Yes | — | — | The agent's subgraph entity ID |

**Response format:** Markdown document with:
- **Reputation Summary** — Aggregated scores from `getSummary()`, tag breakdown, total feedback count
- **Top Feedback Providers** — Most active reviewers with their average scores
- **Reputation Trend** — Recent score trajectory

**GraphQL query used:** `GetReputationSummary` — queries the Reputation Registry subgraph.

---

### 3.8 `erc8004_get_feedback_details`

Get detailed individual feedback records from the Reputation Registry, including signed values and revocation status.

| Parameter | Type | Required | Default | Constraints | Description |
|-----------|------|----------|---------|-------------|-------------|
| `agentId` | `string` | Yes | — | — | The agent's subgraph entity ID |
| `limit` | `number` | No | `50` | int, 1–100 | Maximum number of feedback records |
| `includeRevoked` | `boolean` | No | `false` | — | Include revoked feedback entries |

**Response format:** Detailed feedback records with signed values, tags, revocation status, and reviewer context.

---

### 3.9 `erc8004_get_validation_status`

Check the validation status of an ERC-8004 agent from the Validation Registry (zkML, TEE attestation, or stake-secured re-execution).

| Parameter | Type | Required | Default | Constraints | Description |
|-----------|------|----------|---------|-------------|-------------|
| `agentId` | `string` | Yes | — | — | The agent's subgraph entity ID |

**Response format:** Markdown document with:
- **Validation Status** — Current validation state, method (zkML / TEE / stake-secured), last validated timestamp
- **Validation History** — Recent validation results with scores

---

### 3.10 `erc8004_resolve_agent_services`

Parse the agent's registration file and return typed service endpoints (MCP, A2A, OASF, ENS, DID, email).

| Parameter | Type | Required | Default | Constraints | Description |
|-----------|------|----------|---------|-------------|-------------|
| `agentId` | `string` | Yes | — | — | The agent's subgraph entity ID |

**Response format:** Typed list of service endpoints with protocol, version, endpoint URL, and capabilities (tools/skills/resources). Includes domain verification status via `/.well-known/agent-registration.json`.

---

### 3.11 `erc8004_evaluate_agent_trust`

Composite tool that combines identity, reputation, and validation data to produce a holistic trust evaluation for an agent.

| Parameter | Type | Required | Default | Constraints | Description |
|-----------|------|----------|---------|-------------|-------------|
| `agentId` | `string` | Yes | — | — | The agent's subgraph entity ID |

**Response format:** Trust evaluation combining:
- Identity verification status (registration, active status, ownership)
- Reputation score and trend (from Reputation Registry)
- Validation status (from Validation Registry)
- Overall trust assessment with supporting evidence

---

## 4. Resources

Resources expose read-only, subscribable data for LLM context. Registered via `registerResource`.

### 4.1 Agent Profile Resources

- **`erc8004://agent/{agentId}/profile`** — Full agent profile data (identity, services, metadata)
- **`erc8004://agent/{agentId}/reputation`** — Agent reputation summary
- **`erc8004://agent/{agentId}/validation`** — Agent validation status

Clients can subscribe to these resources for real-time updates when on-chain state changes.

### 4.2 Registry Statistics Resources

- **`erc8004://registry/stats`** — Global registry statistics (total agents, chains, protocols)
- **`erc8004://registry/stats/{chainId}`** — Per-chain registry statistics
- **`erc8004://registry/recent`** — Recently registered or updated agents

### 4.3 Reference Data Resources

- **`erc8004://config/chains`** — Supported chains with contract addresses, subgraph URLs, and status
- **`erc8004://config/contracts`** — Registry contract addresses per chain (Identity, Reputation, Validation)
- **`erc8004://config/tags`** — Known feedback tags and their descriptions

---

## 5. Prompts

Pre-built prompt templates registered via `registerPrompt` that guide LLM interactions with registry data.

### 5.1 `erc8004_evaluate_trustworthiness`

Evaluate an agent's trustworthiness based on its on-chain identity, reputation history, and validation status. Accepts an `agentId` argument and assembles context from all three registries.

### 5.2 `erc8004_compare_agents`

Compare two or more agents by reputation score, validation status, service capabilities, and activity metrics. Accepts multiple `agentId` arguments.

### 5.3 `erc8004_find_agent_for_task`

Given a task description, find and recommend the best-suited registered agents based on their services, reputation, and domain tags.

### 5.4 `erc8004_audit_agent_feedback`

Analyze an agent's feedback history for patterns, anomalies, and overall sentiment trends.

---

## 6. Data Models

All types are defined in `src/types/agent.ts`.

### `AgentRegistrationFile`

On-chain registration metadata indexed by the subgraph from IPFS.

```typescript
interface AgentRegistrationFile {
  name: string | null;
  description: string | null;
  image: string | null;
  active: boolean | null;
  x402Support: boolean | null;
  supportedTrusts: string[];        // "reputation", "crypto-economic", "tee-attestation"
  mcpEndpoint: string | null;
  mcpVersion: string | null;
  mcpTools: string[];
  mcpPrompts: string[];
  mcpResources: string[];
  a2aEndpoint: string | null;
  a2aVersion: string | null;
  a2aSkills: string[];
  ens: string | null;
  did: string | null;
}
```

### `Agent`

Core agent entity from the subgraph.

```typescript
interface Agent {
  id: string;              // Subgraph entity ID (e.g., "1:1213" for mainnet)
  agentId: string;         // On-chain agent ID
  chainId: string;         // Network chain ID
  owner: string;           // Ethereum address of the agent owner
  operators: string[];     // Authorized operator addresses
  agentURI: string | null; // IPFS URI to off-chain metadata
  createdAt: string;       // Unix timestamp
  updatedAt: string;       // Unix timestamp
  totalFeedback: string;   // Total feedback count
  lastActivity: string;    // Unix timestamp of last activity
  registrationFile: AgentRegistrationFile | null;
}
```

### `FeedbackFile`

Content attached to feedback entries, providing context about which MCP/A2A capabilities were reviewed.

```typescript
interface FeedbackFile {
  text: string | null;         // Review text
  mcpTool: string | null;     // MCP tool being reviewed
  mcpPrompt: string | null;   // MCP prompt being reviewed
  mcpResource: string | null; // MCP resource being reviewed
  a2aSkills: string[];        // A2A skills being reviewed
  a2aContextId: string | null;// A2A conversation context
  a2aTaskId: string | null;   // A2A task identifier
}
```

### `Feedback`

A user feedback entry for an agent.

```typescript
interface Feedback {
  id: string;
  value: string;              // Raw score (0–500, maps to 0.0–5.0)
  tag1: string | null;        // Primary tag
  tag2: string | null;        // Secondary tag
  clientAddress: string;      // Ethereum address of reviewer
  createdAt: string;          // Unix timestamp
  revoked: boolean;           // Whether this feedback has been revoked
  feedbackFile: FeedbackFile | null;
}
```

### `AgentStats`

Aggregate statistics from the subgraph.

```typescript
interface AgentStats {
  totalFeedback: string;
  averageFeedbackValue: string;
  averageValidationScore: string;
  totalValidations: string;
  completedValidations: string;
  lastActivity: string;
}
```

### `ReputationSummary`

Aggregated reputation data from the Reputation Registry.

```typescript
interface ReputationSummary {
  agentId: string;
  totalFeedback: string;
  averageScore: string;
  tagBreakdown: Record<string, number>;
  recentTrend: "improving" | "declining" | "stable";
  topProviders: Array<{
    address: string;
    feedbackCount: number;
    averageScore: string;
  }>;
}
```

### `ValidationStatus`

Validation data from the Validation Registry.

```typescript
interface ValidationStatus {
  agentId: string;
  validated: boolean;
  method: "zkml" | "tee-attestation" | "stake-secured" | null;
  lastValidated: string | null;    // Unix timestamp
  validationScore: string | null;
  history: Array<{
    timestamp: string;
    score: string;
    method: string;
  }>;
}
```

### `AgentWithDetails`

Composite type used by detail views — extends `Agent` with feedback, stats, reputation, and validation.

```typescript
interface AgentWithDetails extends Agent {
  feedback: Feedback[];
  stats: AgentStats | null;
  reputation: ReputationSummary | null;
  validation: ValidationStatus | null;
}
```

### `OffChainMetadata`

Raw IPFS JSON structure. Has known fields plus an open index signature for extended attributes.

```typescript
interface OffChainMetadata {
  name?: string;
  type?: string;
  image?: string;
  description?: string;
  active?: boolean;
  services?: Array<{
    name: string;
    version: string;
    endpoint: string;
    skills?: number;
    domains?: number;
  }>;
  registrations?: Array<{        // Cross-registry registrations
    registry: string;
    chainId: string;
    agentId: string;
  }>;
  [key: string]: unknown;  // CERT:*, FITNESS:*, MODEL:*, SOCIAL:*, PRICING:*, etc.
}
```

### `ChainConfig`

Per-chain configuration for multi-chain support.

```typescript
interface ChainConfig {
  chainId: string;
  name: string;
  enabled: boolean;
  subgraphUrl: string;
  contracts: {
    identity: string;       // Identity Registry address
    reputation: string;     // Reputation Registry address
    validation: string;     // Validation Registry address
  };
}
```

---

## 7. External Integrations

### The Graph Subgraphs (Multi-Chain)

The server queries dedicated ERC-8004 subgraphs across multiple chains.

**Primary chains:**

| Chain | Chain ID | Contract Address | Status |
|-------|----------|-----------------|--------|
| Ethereum Mainnet | `1` | `0x8004A169FB4a3325136EB29fA0ceB6D2e539a432` | Production |
| Ethereum Sepolia | `11155111` | `0x8004A818BFB912233c491871b3d84c89A494BD9e` | Testnet |
| Polygon | `137` | Configured via env | Production |
| Base | `8453` | Configured via env | Production |
| Arbitrum | `42161` | Configured via env | Production |
| BNB Chain | `56` | Configured via env | Production |

Additional chains are configured via the `CHAINS` environment variable.

- **Client:** `graphql-request` `GraphQLClient`
- **Security:** All queries MUST use GraphQL variables — never string interpolation with user-supplied values (see Section 10)
- **API key:** Via `Authorization: Bearer` header, never URL parameters

#### GraphQL Query Inventory

| Query | Purpose | Parameters |
|-------|---------|------------|
| `GetAgents` | List all agents | `first`, `skip`, `orderBy`, `orderDirection` |
| `GetAgentsMCP` | List MCP agents | Same as above, filters `mcpEndpoint_not: null` |
| `GetAgentsA2A` | List A2A agents | Same as above, filters `a2aEndpoint_not: null` |
| `SearchAgents` | Search by name | `first`, `skip`, `nameContains` |
| `SearchAgentsMCP` | Search MCP agents by name | Same as above, filters `mcpEndpoint_not: null` |
| `SearchAgentsA2A` | Search A2A agents by name | Same as above, filters `a2aEndpoint_not: null` |
| `GetAgentWithFeedback` | Full detail + feedback + stats | `id`, `feedbackFirst` |
| `GetReputationSummary` | Reputation Registry data | `agentId` |
| `GetValidationStatus` | Validation Registry data | `agentId` |

#### GraphQL Fragments

- **`AGENT_FIELDS`** (listing view): id, agentId, chainId, owner, operators, agentURI, timestamps, totalFeedback, lastActivity, registrationFile (core fields: name, description, image, active, x402Support, supportedTrusts, mcpEndpoint, mcpTools, a2aEndpoint, a2aSkills)
- **`AGENT_FIELDS_FULL`** (detail view): All listing fields plus mcpVersion, mcpPrompts, mcpResources, a2aVersion, ens, did

### IPFS Multi-Gateway Racing

Used by `erc8004_get_agent_metadata` and `erc8004_resolve_agent_services` to fetch off-chain JSON from an agent's `agentURI`.

| Gateway |
|---------|
| `https://ipfs.io/ipfs/` |
| `https://cloudflare-ipfs.com/ipfs/` |
| `https://dweb.link/ipfs/` |
| `https://gateway.pinata.cloud/ipfs/` |

**URI parsing:** Handles `ipfs://`, `ipfs://ipfs/`, bare CID, and `http(s)://` formats.

**Fetching strategy:** Race all allowed gateways simultaneously using `Promise.any()` and abort remaining requests when the first succeeds. This minimizes latency while maximizing availability.

**Timeout:** 15 seconds per gateway attempt (`AbortSignal.timeout(15000)`).

**CID validation:** Validate CID format (CIDv0: `Qm...` 46 chars; CIDv1: `bafy...`) before constructing gateway URLs.

**Response limits:** 1MB maximum for metadata JSON. Stream-count bytes rather than trusting `Content-Length` headers.

**Metadata flattening:** Nested objects are flattened with `:` separators (e.g., `model:name`, `social:twitter`). Arrays of primitives are joined with `, `. Arrays of objects are JSON-serialized.

---

## 8. Transport & Deployment

### Stdio Mode

**Entry point:** `src/index.ts`

```bash
# Development
npm run dev         # tsx src/index.ts

# Production
npm run build       # tsup → dist/
npm run start       # node dist/index.js
```

**Configuration for Claude Desktop / Cursor:**

```json
{
  "mcpServers": {
    "erc-8004-agents": {
      "command": "node",
      "args": ["/path/to/dist/index.js"]
    }
  }
}
```

### HTTP Mode (Streamable HTTP)

**Entry point:** `src/http.ts`

```bash
# Development
npm run dev:http    # tsx src/http.ts

# Production
npm run build       # tsup → dist/
npm run start:http  # node dist/http.js
```

**Express server** listening on port `3100` (configurable via `PORT` env var). Binds to `127.0.0.1` for local deployments.

#### HTTP Endpoints

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/mcp` | Main MCP endpoint — handles tool calls via Streamable HTTP transport |
| `GET` | `/mcp` | SSE stream for server-initiated notifications (requires `mcp-session-id` header) |
| `DELETE` | `/mcp` | Close a session (requires `mcp-session-id` header) |
| `GET` | `/health` | Health check — returns `{ status, server, sessions }` |
| `GET` | `/livez` | Liveness probe — process health, no dependency checks |
| `GET` | `/readyz` | Readiness probe — subgraph + IPFS + Redis reachability |
| `GET` | `/.well-known/oauth-protected-resource` | OAuth 2.1 protected resource metadata |

#### Session Management

- Each new `POST /mcp` without a valid `mcp-session-id` creates a new session with a UUID-based session ID.
- Sessions are stored in an in-memory `Map<string, StreamableHTTPServerTransport>`.
- Session cleanup occurs on `DELETE /mcp` or when the transport's `onclose` fires.
- Each session gets its own `McpServer` instance and `StreamableHTTPServerTransport`.
- `Mcp-Session-Id` headers are validated to prevent session fixation.

#### Authentication (HTTP Mode)

OAuth 2.1 with PKCE is required for HTTP transport:

- Server serves `/.well-known/oauth-protected-resource` metadata
- PKCE required for all clients
- Resource Indicators (RFC 8707) to prevent token misuse
- Client ID Metadata Documents (CIMD) for client identity (no mandatory Dynamic Client Registration)
- Client Credentials Flow (SEP-1046) for service-to-service access (headless agents)
- Incremental scope consent via `WWW-Authenticate` headers
- Returns HTTP 403 for invalid `Origin` headers

### Docker Deployment

```dockerfile
# Multi-stage build
FROM node:20-alpine AS builder
# ... build steps ...

FROM node:20-alpine AS production
# Uses stdio transport for Docker MCP Catalog compatibility
```

### npx Execution

Published as `@erc8004/mcp-server` with a `bin` entry for direct `npx` execution:

```bash
npx @erc8004/mcp-server
```

### Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | `3100` | HTTP server port (HTTP mode only) |
| `GRAPH_API_KEY` | — | The Graph Gateway API key |
| `CHAINS` | `"1,11155111"` | Comma-separated chain IDs to enable |
| `ENABLE_ETHEREUM` | `true` | Enable Ethereum mainnet |
| `ENABLE_SEPOLIA` | `true` | Enable Sepolia testnet |
| `ENABLE_POLYGON` | `false` | Enable Polygon |
| `ENABLE_BASE` | `false` | Enable Base |
| `ENABLE_ARBITRUM` | `false` | Enable Arbitrum |
| `REDIS_URL` | — | Redis URL for L2 cache (optional) |
| `LOG_LEVEL` | `"info"` | Logging level (pino) |
| `BIND_ADDRESS` | `127.0.0.1` | HTTP bind address |

### Build Configuration

- **Bundler:** tsup
- **Output format:** ESM
- **Target:** Node 20
- **Entry points:** `src/index.ts`, `src/http.ts`
- **JSON Schema dialect:** 2020-12 for input schemas

---

## 9. Key Features

### MCP Spec Alignment

The server implements features from the latest MCP specification:

- **Three primitives:** Tools, Resources, and Prompts (not just Tools)
- **Structured tool outputs:** All tools return `structuredContent` (JSON) alongside human-readable `content` (markdown)
- **Tool annotations:** All tools marked `readOnly: true` since none modify on-chain state
- **Server identity:** Identity documents at well-known locations with icons for UI display
- **Async tasks (experimental):** Long-running operations (bulk IPFS metadata resolution) return task handles with `working`/`completed`/`failed` states for client polling
- **Streamable HTTP:** Support for both stateful and stateless modes

### Multi-Chain Support

- Configurable per-chain RPC and subgraph endpoints via environment variables
- Feature flags per chain (`ENABLE_ETHEREUM=true`, `ENABLE_BASE=true`)
- Chain ID included in all agent entity IDs and query responses
- Mainnet (`0x8004A169FB4a3325136EB29fA0ceB6D2e539a432`) and Sepolia (`0x8004A818BFB912233c491871b3d84c89A494BD9e`) supported by default

### Three-Registry Coverage

- **Identity Registry** — Agent registration, ownership, metadata (ERC-721-based NFTs)
- **Reputation Registry** — Structured feedback with signed values, tags, and revocability
- **Validation Registry** — Cryptographic or economic verification (zkML, TEE attestation, stake-secured re-execution)

### Protocol Filtering (MCP / A2A)

All listing and search tools support an optional `protocol` parameter that filters agents by their registered service endpoints:
- `"mcp"` — Only agents with a non-null `mcpEndpoint`
- `"a2a"` — Only agents with a non-null `a2aEndpoint`
- Omitted — All agents regardless of protocol

Implemented via separate GraphQL queries with `where` clauses on the `registrationFile_` relation.

### Pagination & Sorting

`erc8004_list_agents` supports full server-side pagination and sorting:
- Page-based pagination (1-indexed) with configurable page size (1–100)
- Sorting by `createdAt`, `updatedAt`, `totalFeedback`, or `lastActivity`
- Ascending or descending order
- Translated to GraphQL `first`, `skip`, `orderBy`, `orderDirection` parameters

### IPFS Resilience

The metadata tools handle unreliable IPFS infrastructure:
- Four gateways raced simultaneously via `Promise.any()` (ipfs.io, cloudflare-ipfs.com, dweb.link, gateway.pinata.cloud)
- 15-second timeout per attempt
- Supports multiple URI formats (`ipfs://`, `ipfs://ipfs/`, bare CID, HTTP)
- CID format validation before gateway URL construction
- 1MB response body limit
- Graceful error message when all gateways fail

### Zod Input Validation

All tool inputs are validated with Zod schemas at the MCP SDK level:
- Type checking (string, number, enum)
- Range constraints (`min`, `max` on numbers)
- Default values for optional parameters
- Descriptive parameter documentation via `.describe()`

### Markdown Formatting

All tool responses are formatted as human-readable markdown:
- Hierarchical headers (`#`, `##`) for document structure
- Bullet lists for agent listings
- Truncated addresses (`0x1234...abcd`) for readability
- Relative timestamps ("5 minutes ago") alongside absolute dates
- Visual score histograms using `█` block characters
- Score normalization (raw 0–500 → 0.0/5.0 display)

### Formatting Utilities

| Function | Purpose |
|----------|---------|
| `truncateAddress(address)` | Shorten Ethereum address to `0x1234...abcd` |
| `getDisplayName(agent)` | Agent name with fallback to `Agent #N` |
| `formatDate(timestamp)` | Unix timestamp → `"Jan 1, 2025"` |
| `formatDateTime(timestamp)` | Unix timestamp → `"Jan 1, 2025, 12:00 PM"` |
| `formatRelativeTime(timestamp)` | Unix timestamp → `"5 minutes ago"` |
| `getProtocols(agent)` | Returns `["MCP"]`, `["A2A"]`, `["MCP", "A2A"]`, or `["CUSTOM"]` |
| `formatFeedbackScore(value)` | Raw integer (0–500) → `"X.X/5.0"` |

---

## 10. Security

### GraphQL Injection Prevention

- **All subgraph queries MUST use GraphQL variables** — never string concatenation with user-supplied values
- Parameterized queries with typed variables: `query GetAgent($id: ID!) { agent(id: $id) { ... } }`
- Query depth limits: maximum 10
- Hard timeouts: 5–10 seconds on all subgraph requests

### IPFS SSRF Protection

- Hardcoded allowlist of trusted gateways (ipfs.io, cloudflare-ipfs.com, dweb.link, gateway.pinata.cloud)
- DNS resolution validation: reject private IP ranges (127.0.0.0/8, 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16, 169.254.169.254)
- HTTPS only — reject `http:`, `file:`, `ftp:` schemes
- CID format validation before URL construction
- Subdomain-style gateways (`{CID}.ipfs.gateway.com`) preferred for origin isolation
- Response body limit: 1MB, stream-counted (not trusting `Content-Length`)
- HTTP redirects disabled (`maxRedirects: 0`)

### HTTP Session & Transport Security

- Validate `Mcp-Session-Id` headers to prevent session fixation
- Explicit CORS origin allowlists (never wildcard `*`)
- `Mcp-Session-Id` and `Authorization` in `Access-Control-Allow-Headers`
- Security headers: `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Content-Security-Policy: default-src 'none'`
- HTTP 403 for invalid `Origin` headers
- Bind to `127.0.0.1` for local deployments

### API Key Management

- The Graph API keys via `Authorization: Bearer` header (not URL parameters)
- Keys restricted to specific subgraphs in Subgraph Studio
- Spending limits enabled as circuit breaker against compromised keys
- Keys stored in secrets manager with runtime injection — never hardcoded

### Rate Limiting

- **Infrastructure level:** Nginx `limit_req_zone` at 10 req/s with burst of 20
- **Application level:** `rate-limiter-flexible` with per-tool limits (IPFS metadata resolution gets lower limits than cached subgraph queries)
- **Per-client tracking** when OAuth is enabled, falling back to IP-based limits

---

## 11. Caching & Resilience

### Two-Tier Caching

**L1 — In-process LRU cache** (`lru-cache`):
- Agent metadata (name, description): 5–15 minute TTL
- Agent statistics: 30–60 second TTL
- IPFS content (addressed by CID): cached indefinitely (immutable)
- Subgraph `_meta` block number: polled every 10–15 seconds
- `allowStale: true` with `fetchMethod` for stale-while-revalidate pattern

**L2 — Redis (optional):** For multi-instance deployments. Same TTL strategy as L1.

### Circuit Breakers

Separate circuit breakers (via `opossum`) for each external dependency:
- The Graph subgraph (per chain)
- Each IPFS gateway

Configuration:
- 50% error threshold
- 30-second reset timeout
- 5-call volume threshold
- Fallback: return cached data with staleness indicators

### Retry Logic

Exponential backoff with full jitter (delay × random(0.5, 1.5)):
- Maximum 3 retries
- 30-second maximum delay
- Only retry on transient errors (ECONNRESET, 429, 503) — not on 4xx client errors

### Observability

- **Logging:** `pino` for structured JSON logging
- **Tracing:** OpenTelemetry SDK for distributed tracing across subgraph and IPFS calls
- **Metrics:** Prometheus exporter for query latency histograms, cache hit/miss counters, circuit breaker state, active connections
- **Log-trace correlation:** `@opentelemetry/instrumentation-pino` for automatic `traceId`/`spanId` injection
- **Health endpoints:** `/livez` (process health) and `/readyz` (dependency reachability)

---

## 12. Testing Strategy

### Layer 1 — Unit Tests

- Mock external dependencies at the network level using `msw` (Mock Service Worker)
- Reusable mock factories for subgraph responses and IPFS metadata
- Error scenario coverage: timeouts, rate limits, indexing errors, partial data
- Test each tool handler independently with known inputs and expected outputs

### Layer 2 — Property-Based Tests

- `fast-check` for generating random Ethereum addresses, CIDs, pagination parameters, search strings
- Verify Zod schemas correctly accept valid inputs and reject invalid ones
- Test cache key determinism, query building (no undefined values leak), serialization roundtrips

### Layer 3 — Integration Tests (MCP Protocol)

- Use `@modelcontextprotocol/sdk` Client class with `StdioClientTransport`
- Verify tool discovery (`tools/list`), resource listing, prompt listing
- Execute each tool and validate response schemas (both `content` and `structuredContent`)
- Test full MCP protocol flow: JSON-RPC framing, capability negotiation, error handling

### Layer 4 — E2E Tests (CI/CD)

- Build server, launch as subprocess, connect via MCP Inspector CLI
- Validate all tools against mocked backends
- GitHub Actions pipeline: lint → typecheck → unit tests → property tests → integration tests → E2E tests

---

## 13. Non-Functional Requirements

### Error Handling

- Every tool handler is wrapped in a try/catch that returns `isError: true` with a descriptive, actionable message.
- Error messages guide the agent's next action (e.g., "Agent not found — try `erc8004_search_agents` to find the correct ID").
- IPFS failures are caught per-gateway and only surface after all gateways are exhausted.
- Circuit breaker fallbacks return cached data with staleness indicators rather than hard failures.
- `null` agent results return a "not found" message rather than throwing.

### Timeouts

- IPFS gateway requests: 15 seconds per attempt via `AbortSignal.timeout(15000)`.
- Subgraph queries: 5–10 seconds hard timeout.

### Input Validation

- All parameters validated at the MCP SDK layer via Zod.
- Integer constraints enforced (`min(1)`, `max(100)`).
- Enum validation for `protocol`, `sortBy`, `sortDirection`.
- CID format validation for IPFS-related operations.
- Default values applied before handlers execute.

### Session Management (HTTP Mode)

- In-memory session store (not persisted across restarts).
- UUID-based session IDs generated via `crypto.randomUUID()`.
- Sessions cleaned up on explicit `DELETE` or transport close.
- Each session is isolated with its own server instance.
- Session ID validation to prevent fixation attacks.

### Dependencies

| Package | Purpose |
|---------|---------|
| `@modelcontextprotocol/sdk` | MCP server SDK (stdio + streamable HTTP transports, Resources, Prompts) |
| `express` | HTTP server for streamable HTTP mode |
| `graphql` | GraphQL core (required by graphql-request) |
| `graphql-request` | Lightweight GraphQL client for subgraph queries |
| `zod` | Input schema validation |
| `lru-cache` | L1 in-process cache |
| `opossum` | Circuit breaker |
| `pino` | Structured JSON logging |
| `rate-limiter-flexible` | Application-level rate limiting |
| `msw` | Mock Service Worker (dev dependency — testing) |
| `fast-check` | Property-based testing (dev dependency — testing) |

---

## 14. File Structure

```text
src/
├── index.ts                  # Stdio entry point
├── http.ts                   # HTTP/Express entry point
├── server.ts                 # MCP server creation, tool/resource/prompt registration
├── config/
│   └── chains.ts             # Multi-chain configuration and feature flags
├── cache/
│   ├── lru.ts                # L1 in-process LRU cache
│   └── redis.ts              # L2 Redis cache (optional)
├── resilience/
│   ├── circuit-breaker.ts    # Circuit breakers per external dependency
│   └── retry.ts              # Exponential backoff with jitter
├── auth/
│   └── oauth.ts              # OAuth 2.1 with PKCE (HTTP mode)
├── subgraph/
│   ├── client.ts             # GraphQL client configuration (multi-chain)
│   └── queries.ts            # All GraphQL queries and data-fetching functions
├── tools/
│   ├── search-agents.ts      # erc8004_search_agents handler
│   ├── list-agents.ts        # erc8004_list_agents handler
│   ├── get-agent.ts          # erc8004_get_agent handler
│   ├── get-agent-feedback.ts # erc8004_get_agent_feedback handler
│   ├── get-agent-stats.ts    # erc8004_get_agent_stats handler
│   ├── get-agent-metadata.ts # erc8004_get_agent_metadata handler
│   ├── get-reputation.ts     # erc8004_get_reputation_summary handler
│   ├── get-feedback-details.ts # erc8004_get_feedback_details handler
│   ├── get-validation.ts     # erc8004_get_validation_status handler
│   ├── resolve-services.ts   # erc8004_resolve_agent_services handler
│   └── evaluate-trust.ts     # erc8004_evaluate_agent_trust handler
├── resources/
│   ├── agent-profile.ts      # Agent profile resources
│   ├── registry-stats.ts     # Registry statistics resources
│   └── reference-data.ts     # Chain/contract/tag reference data
├── prompts/
│   ├── evaluate-trust.ts     # Trustworthiness evaluation prompt
│   ├── compare-agents.ts     # Agent comparison prompt
│   ├── find-agent.ts         # Task-based agent finder prompt
│   └── audit-feedback.ts     # Feedback audit prompt
├── types/
│   └── agent.ts              # All TypeScript interfaces
└── utils/
    ├── format.ts             # Display formatting utilities
    ├── ipfs.ts               # IPFS gateway racing, CID validation, SSRF protection
    ├── security.ts           # CORS, headers, input sanitization
    └── observability.ts      # Pino logging, OpenTelemetry, Prometheus metrics
```
