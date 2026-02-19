import { gql } from "graphql-request";
import { getDefaultClient, getClient, resilientQuery } from "./client.js";
import { agentCache, statsCache, withCache } from "../cache/lru.js";
import { getEnabledChains } from "../config/chains.js";
import type {
  Agent,
  Feedback,
  AgentStats,
  AgentWithDetails,
} from "../types/agent.js";

function defaultChainId(): string {
  const chains = getEnabledChains();
  return chains[0] ?? "1";
}

// GraphQL fragment for agent fields (listing view)
const AGENT_FIELDS = `
  id
  agentId
  chainId
  owner
  operators
  agentURI
  createdAt
  updatedAt
  totalFeedback
  lastActivity
  registrationFile {
    name
    description
    image
    active
    x402Support
    supportedTrusts
    mcpEndpoint
    mcpTools
    a2aEndpoint
    a2aSkills
  }
`;

// GraphQL fragment for full agent fields (detail view)
const AGENT_FIELDS_FULL = `
  id
  agentId
  chainId
  owner
  operators
  agentURI
  createdAt
  updatedAt
  totalFeedback
  lastActivity
  registrationFile {
    name
    description
    image
    active
    x402Support
    supportedTrusts
    mcpEndpoint
    mcpVersion
    mcpTools
    mcpPrompts
    mcpResources
    a2aEndpoint
    a2aVersion
    a2aSkills
    ens
    did
  }
`;

// --- List queries ---

const GET_AGENTS = gql`
  query GetAgents($first: Int!, $skip: Int!, $orderBy: Agent_orderBy!, $orderDirection: OrderDirection!) {
    agents(first: $first, skip: $skip, orderBy: $orderBy, orderDirection: $orderDirection) {
      ${AGENT_FIELDS}
    }
  }
`;

const GET_AGENTS_MCP = gql`
  query GetAgentsMCP($first: Int!, $skip: Int!, $orderBy: Agent_orderBy!, $orderDirection: OrderDirection!) {
    agents(first: $first, skip: $skip, orderBy: $orderBy, orderDirection: $orderDirection, where: { registrationFile_: { mcpEndpoint_not: null } }) {
      ${AGENT_FIELDS}
    }
  }
`;

const GET_AGENTS_A2A = gql`
  query GetAgentsA2A($first: Int!, $skip: Int!, $orderBy: Agent_orderBy!, $orderDirection: OrderDirection!) {
    agents(first: $first, skip: $skip, orderBy: $orderBy, orderDirection: $orderDirection, where: { registrationFile_: { a2aEndpoint_not: null } }) {
      ${AGENT_FIELDS}
    }
  }
`;

// Chain-filtered list queries
const GET_AGENTS_CHAIN = gql`
  query GetAgentsChain($first: Int!, $skip: Int!, $orderBy: Agent_orderBy!, $orderDirection: OrderDirection!, $chainId: String!) {
    agents(first: $first, skip: $skip, orderBy: $orderBy, orderDirection: $orderDirection, where: { chainId: $chainId }) {
      ${AGENT_FIELDS}
    }
  }
`;

const GET_AGENTS_MCP_CHAIN = gql`
  query GetAgentsMCPChain($first: Int!, $skip: Int!, $orderBy: Agent_orderBy!, $orderDirection: OrderDirection!, $chainId: String!) {
    agents(first: $first, skip: $skip, orderBy: $orderBy, orderDirection: $orderDirection, where: { chainId: $chainId, registrationFile_: { mcpEndpoint_not: null } }) {
      ${AGENT_FIELDS}
    }
  }
`;

const GET_AGENTS_A2A_CHAIN = gql`
  query GetAgentsA2AChain($first: Int!, $skip: Int!, $orderBy: Agent_orderBy!, $orderDirection: OrderDirection!, $chainId: String!) {
    agents(first: $first, skip: $skip, orderBy: $orderBy, orderDirection: $orderDirection, where: { chainId: $chainId, registrationFile_: { a2aEndpoint_not: null } }) {
      ${AGENT_FIELDS}
    }
  }
`;

// --- Search queries ---

const SEARCH_AGENTS = gql`
  query SearchAgents($first: Int!, $skip: Int!, $nameContains: String!) {
    agents(where: { registrationFile_: { name_contains_nocase: $nameContains } }, first: $first, skip: $skip, orderBy: createdAt, orderDirection: desc) {
      ${AGENT_FIELDS}
    }
  }
`;

const SEARCH_AGENTS_MCP = gql`
  query SearchAgentsMCP($first: Int!, $skip: Int!, $nameContains: String!) {
    agents(where: { registrationFile_: { name_contains_nocase: $nameContains, mcpEndpoint_not: null } }, first: $first, skip: $skip, orderBy: createdAt, orderDirection: desc) {
      ${AGENT_FIELDS}
    }
  }
`;

const SEARCH_AGENTS_A2A = gql`
  query SearchAgentsA2A($first: Int!, $skip: Int!, $nameContains: String!) {
    agents(where: { registrationFile_: { name_contains_nocase: $nameContains, a2aEndpoint_not: null } }, first: $first, skip: $skip, orderBy: createdAt, orderDirection: desc) {
      ${AGENT_FIELDS}
    }
  }
`;

// Chain-filtered search queries
const SEARCH_AGENTS_CHAIN = gql`
  query SearchAgentsChain($first: Int!, $skip: Int!, $nameContains: String!, $chainId: String!) {
    agents(where: { chainId: $chainId, registrationFile_: { name_contains_nocase: $nameContains } }, first: $first, skip: $skip, orderBy: createdAt, orderDirection: desc) {
      ${AGENT_FIELDS}
    }
  }
`;

const SEARCH_AGENTS_MCP_CHAIN = gql`
  query SearchAgentsMCPChain($first: Int!, $skip: Int!, $nameContains: String!, $chainId: String!) {
    agents(where: { chainId: $chainId, registrationFile_: { name_contains_nocase: $nameContains, mcpEndpoint_not: null } }, first: $first, skip: $skip, orderBy: createdAt, orderDirection: desc) {
      ${AGENT_FIELDS}
    }
  }
`;

const SEARCH_AGENTS_A2A_CHAIN = gql`
  query SearchAgentsA2AChain($first: Int!, $skip: Int!, $nameContains: String!, $chainId: String!) {
    agents(where: { chainId: $chainId, registrationFile_: { name_contains_nocase: $nameContains, a2aEndpoint_not: null } }, first: $first, skip: $skip, orderBy: createdAt, orderDirection: desc) {
      ${AGENT_FIELDS}
    }
  }
`;

// --- Detail query (agent + feedback + stats) ---

const GET_AGENT_WITH_FEEDBACK = gql`
  query GetAgentWithFeedback($id: ID!, $feedbackFirst: Int!) {
    agent(id: $id) {
      ${AGENT_FIELDS_FULL}
      feedback(where: { isRevoked: false }, orderBy: createdAt, orderDirection: desc, first: $feedbackFirst) {
        id
        value
        tag1
        tag2
        clientAddress
        createdAt
        feedbackFile {
          text
          mcpTool
          mcpPrompt
          mcpResource
          a2aSkills
          a2aContextId
          a2aTaskId
        }
      }
    }
    agentStats(id: $id) {
      totalFeedback
      averageFeedbackValue
      averageValidationScore
      totalValidations
      completedValidations
      lastActivity
    }
  }
`;

// Feedback including revoked entries
const GET_AGENT_WITH_FEEDBACK_INCLUDING_REVOKED = gql`
  query GetAgentWithFeedbackIncludingRevoked($id: ID!, $feedbackFirst: Int!) {
    agent(id: $id) {
      ${AGENT_FIELDS_FULL}
      feedback(orderBy: createdAt, orderDirection: desc, first: $feedbackFirst) {
        id
        value
        tag1
        tag2
        clientAddress
        createdAt
        isRevoked
        feedbackFile {
          text
          mcpTool
          mcpPrompt
          mcpResource
          a2aSkills
          a2aContextId
          a2aTaskId
        }
      }
    }
    agentStats(id: $id) {
      totalFeedback
      averageFeedbackValue
      averageValidationScore
      totalValidations
      completedValidations
      lastActivity
    }
  }
`;

// Registry stats query
const GET_REGISTRY_STATS = gql`
  query GetRegistryStats {
    agents(first: 1000) {
      id
      chainId
      registrationFile {
        mcpEndpoint
        a2aEndpoint
        active
      }
    }
  }
`;

// Recent agents query
const GET_RECENT_AGENTS = gql`
  query GetRecentAgents($first: Int!) {
    agents(first: $first, orderBy: createdAt, orderDirection: desc) {
      ${AGENT_FIELDS}
    }
  }
`;

// --- Handler types ---

export type OrderBy =
  | "createdAt"
  | "updatedAt"
  | "lastActivity"
  | "totalFeedback";
export type OrderDirection = "asc" | "desc";

interface GetAgentsParams {
  first?: number;
  skip?: number;
  orderBy?: OrderBy;
  orderDirection?: OrderDirection;
  protocol?: string;
  chain?: string;
}

interface SearchAgentsParams {
  query: string;
  first?: number;
  skip?: number;
  protocol?: string;
  chain?: string;
}

// --- Handler functions ---

function getClientForChain(chain?: string) {
  if (chain) return getClient(chain);
  return getDefaultClient();
}

export async function getAgents(
  params: GetAgentsParams = {}
): Promise<Agent[]> {
  const {
    first = 20,
    skip = 0,
    orderBy = "createdAt",
    orderDirection = "desc",
    protocol,
    chain,
  } = params;

  const cacheKey = `agents:${JSON.stringify({ first, skip, orderBy, orderDirection, protocol, chain })}`;

  return withCache(agentCache, cacheKey, async () => {
    const chainId = chain ?? defaultChainId();
    const graphqlClient = getClientForChain(chain);

    if (chain) {
      let query = GET_AGENTS_CHAIN;
      if (protocol === "mcp") query = GET_AGENTS_MCP_CHAIN;
      else if (protocol === "a2a") query = GET_AGENTS_A2A_CHAIN;

      const response = await resilientQuery<{ agents: Agent[] }>(chainId, () =>
        graphqlClient.request<{ agents: Agent[] }>(query, {
          first,
          skip,
          orderBy,
          orderDirection,
          chainId: chain,
        }),
      );
      return response.agents;
    }

    let query = GET_AGENTS;
    if (protocol === "mcp") query = GET_AGENTS_MCP;
    else if (protocol === "a2a") query = GET_AGENTS_A2A;

    const response = await resilientQuery<{ agents: Agent[] }>(chainId, () =>
      graphqlClient.request<{ agents: Agent[] }>(query, {
        first,
        skip,
        orderBy,
        orderDirection,
      }),
    );
    return response.agents;
  }) as Promise<Agent[]>;
}

export async function searchAgents(
  params: SearchAgentsParams
): Promise<Agent[]> {
  const { query, first = 50, skip = 0, protocol, chain } = params;

  const cacheKey = `search:${query}:${protocol ?? ""}:${chain ?? ""}:${first}`;

  return withCache(agentCache, cacheKey, async () => {
    const chainId = chain ?? defaultChainId();
    const graphqlClient = getClientForChain(chain);

    if (chain) {
      let gqlQuery = SEARCH_AGENTS_CHAIN;
      if (protocol === "mcp") gqlQuery = SEARCH_AGENTS_MCP_CHAIN;
      else if (protocol === "a2a") gqlQuery = SEARCH_AGENTS_A2A_CHAIN;

      const response = await resilientQuery<{ agents: Agent[] }>(chainId, () =>
        graphqlClient.request<{ agents: Agent[] }>(gqlQuery, {
          first,
          skip,
          nameContains: query,
          chainId: chain,
        }),
      );
      return response.agents;
    }

    let gqlQuery = SEARCH_AGENTS;
    if (protocol === "mcp") gqlQuery = SEARCH_AGENTS_MCP;
    else if (protocol === "a2a") gqlQuery = SEARCH_AGENTS_A2A;

    const response = await resilientQuery<{ agents: Agent[] }>(chainId, () =>
      graphqlClient.request<{ agents: Agent[] }>(gqlQuery, {
        first,
        skip,
        nameContains: query,
      }),
    );
    return response.agents;
  }) as Promise<Agent[]>;
}

export async function getAgentWithFeedback(
  id: string,
  feedbackFirst: number = 50
): Promise<AgentWithDetails | null> {
  const cacheKey = `agent:${id}:${feedbackFirst}`;

  return withCache(agentCache, cacheKey, async () => {
    const chainId = defaultChainId();
    const graphqlClient = getDefaultClient();
    const response = await resilientQuery<{
      agent: (Agent & { feedback: Feedback[] }) | null;
      agentStats: AgentStats | null;
    }>(chainId, () =>
      graphqlClient.request<{
        agent: (Agent & { feedback: Feedback[] }) | null;
        agentStats: AgentStats | null;
      }>(GET_AGENT_WITH_FEEDBACK, { id, feedbackFirst }),
    );

    if (!response.agent) return null;

    return {
      ...response.agent,
      stats: response.agentStats,
      reputation: null,
      validation: null,
    };
  }) as Promise<AgentWithDetails | null>;
}

export async function getAgentWithFeedbackIncludingRevoked(
  id: string,
  feedbackFirst: number = 50
): Promise<AgentWithDetails | null> {
  const cacheKey = `agent:${id}:${feedbackFirst}:revoked`;

  return withCache(agentCache, cacheKey, async () => {
    const chainId = defaultChainId();
    const graphqlClient = getDefaultClient();
    const response = await resilientQuery<{
      agent: (Agent & { feedback: (Feedback & { isRevoked: boolean })[] }) | null;
      agentStats: AgentStats | null;
    }>(chainId, () =>
      graphqlClient.request<{
        agent: (Agent & { feedback: (Feedback & { isRevoked: boolean })[] }) | null;
        agentStats: AgentStats | null;
      }>(GET_AGENT_WITH_FEEDBACK_INCLUDING_REVOKED, { id, feedbackFirst }),
    );

    if (!response.agent) return null;

    // Map isRevoked to revoked field
    const feedback = response.agent.feedback.map((fb) => ({
      ...fb,
      revoked: fb.isRevoked,
    }));

    return {
      ...response.agent,
      feedback,
      stats: response.agentStats,
      reputation: null,
      validation: null,
    };
  }) as Promise<AgentWithDetails | null>;
}

type RegistryStatsResult = {
  totalAgents: number;
  chains: Record<string, number>;
  protocols: { mcp: number; a2a: number; custom: number };
  activeAgents: number;
};

export async function getRegistryStats(): Promise<RegistryStatsResult> {
  return withCache(statsCache, "registry:stats", async () => {
    const chainId = defaultChainId();
    const graphqlClient = getDefaultClient();
    const response = await resilientQuery<{
      agents: Array<{
        id: string;
        chainId: string;
        registrationFile: {
          mcpEndpoint: string | null;
          a2aEndpoint: string | null;
          active: boolean | null;
        } | null;
      }>;
    }>(chainId, () =>
      graphqlClient.request<{
        agents: Array<{
          id: string;
          chainId: string;
          registrationFile: {
            mcpEndpoint: string | null;
            a2aEndpoint: string | null;
            active: boolean | null;
          } | null;
        }>;
      }>(GET_REGISTRY_STATS),
    );

    const agents = response.agents;
    const chains: Record<string, number> = {};
    let mcp = 0;
    let a2a = 0;
    let custom = 0;
    let active = 0;

    for (const agent of agents) {
      chains[agent.chainId] = (chains[agent.chainId] || 0) + 1;
      const reg = agent.registrationFile;
      if (reg?.mcpEndpoint) mcp++;
      if (reg?.a2aEndpoint) a2a++;
      if (!reg?.mcpEndpoint && !reg?.a2aEndpoint) custom++;
      if (reg?.active) active++;
    }

    return {
      totalAgents: agents.length,
      chains,
      protocols: { mcp, a2a, custom },
      activeAgents: active,
    };
  }) as Promise<RegistryStatsResult>;
}

export async function getRecentAgents(first: number = 10): Promise<Agent[]> {
  return withCache(statsCache, `recent:${first}`, async () => {
    const chainId = defaultChainId();
    const graphqlClient = getDefaultClient();
    const response = await resilientQuery<{ agents: Agent[] }>(chainId, () =>
      graphqlClient.request<{ agents: Agent[] }>(GET_RECENT_AGENTS, { first }),
    );
    return response.agents;
  }) as Promise<Agent[]>;
}

export function computeReputationSummary(
  agent: AgentWithDetails
): AgentWithDetails["reputation"] {
  if (agent.feedback.length === 0) return null;

  const tagBreakdown: Record<string, number> = {};
  const providerMap: Record<string, { total: number; count: number }> = {};

  for (const fb of agent.feedback) {
    if (fb.tag1) tagBreakdown[fb.tag1] = (tagBreakdown[fb.tag1] || 0) + 1;
    if (fb.tag2) tagBreakdown[fb.tag2] = (tagBreakdown[fb.tag2] || 0) + 1;

    const val = parseInt(fb.value);
    if (!isNaN(val)) {
      if (!providerMap[fb.clientAddress]) {
        providerMap[fb.clientAddress] = { total: 0, count: 0 };
      }
      providerMap[fb.clientAddress].total += val;
      providerMap[fb.clientAddress].count++;
    }
  }

  const topProviders = Object.entries(providerMap)
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 5)
    .map(([address, data]) => ({
      address,
      feedbackCount: data.count,
      averageScore: (data.total / data.count / 100).toFixed(1),
    }));

  // Compute trend: compare last 10 vs prev 10 average
  const sorted = [...agent.feedback].sort(
    (a, b) => parseInt(b.createdAt) - parseInt(a.createdAt)
  );
  const recent = sorted.slice(0, 10);
  const prev = sorted.slice(10, 20);

  let recentTrend: "improving" | "declining" | "stable" = "stable";
  if (recent.length >= 3 && prev.length >= 3) {
    const recentAvg =
      recent.reduce((s, f) => s + parseInt(f.value), 0) / recent.length;
    const prevAvg =
      prev.reduce((s, f) => s + parseInt(f.value), 0) / prev.length;
    const diff = recentAvg - prevAvg;
    if (diff > 20) recentTrend = "improving";
    else if (diff < -20) recentTrend = "declining";
  }

  const totalScore = agent.feedback.reduce(
    (s, f) => s + parseInt(f.value),
    0
  );
  const averageScore = (totalScore / agent.feedback.length / 100).toFixed(1);

  return {
    agentId: agent.agentId,
    totalFeedback: String(agent.feedback.length),
    averageScore,
    tagBreakdown,
    recentTrend,
    topProviders,
  };
}

export function computeValidationStatus(
  agent: AgentWithDetails
): NonNullable<AgentWithDetails["validation"]> {
  const stats = agent.stats;
  if (!stats || parseInt(stats.totalValidations) === 0) {
    return {
      agentId: agent.agentId,
      validated: false,
      method: null,
      lastValidated: null,
      validationScore: null,
      history: [],
    };
  }

  // Determine method from supported trusts
  const trusts = agent.registrationFile?.supportedTrusts || [];
  let method: "zkml" | "tee-attestation" | "stake-secured" | null = null;
  if (trusts.includes("tee-attestation")) method = "tee-attestation";
  else if (trusts.includes("crypto-economic")) method = "stake-secured";
  else if (trusts.length > 0) method = "zkml";

  return {
    agentId: agent.agentId,
    validated: parseInt(stats.completedValidations) > 0,
    method,
    lastValidated: stats.lastActivity !== "0" ? stats.lastActivity : null,
    validationScore: stats.averageValidationScore,
    history: [],
  };
}
