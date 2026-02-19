import { GraphQLClient } from "graphql-request";
import { getEnabledChains, resolveSubgraphUrl, getGraphApiKey } from "../config/chains.js";
import { getBreaker } from "../resilience/circuit-breaker.js";
import { withRetry } from "../resilience/retry.js";

const clients = new Map<string, GraphQLClient>();

function createClient(chainId: string): GraphQLClient | null {
  const url = resolveSubgraphUrl(chainId);
  if (!url) return null;

  const apiKey = getGraphApiKey();
  return new GraphQLClient(url, {
    signal: AbortSignal.timeout(10000),
    headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
  });
}

export function getClient(chainId: string): GraphQLClient {
  const existing = clients.get(chainId);
  if (existing) return existing;

  const client = createClient(chainId);
  if (!client) {
    throw new Error(`No subgraph configuration for chain ${chainId}`);
  }
  clients.set(chainId, client);
  return client;
}

export function getAllClients(): Map<string, GraphQLClient> {
  for (const chainId of getEnabledChains()) {
    if (!clients.has(chainId)) {
      const client = createClient(chainId);
      if (client) clients.set(chainId, client);
    }
  }
  return clients;
}

export function getDefaultClient(): GraphQLClient {
  // Use the first enabled chain, fallback to the hardcoded URL
  const chains = getEnabledChains();
  if (chains.length > 0) {
    return getClient(chains[0]);
  }
  // Fallback: hardcoded URL for backward compatibility
  const apiKey = getGraphApiKey();
  return new GraphQLClient(
    `https://gateway.thegraph.com/api/${apiKey}/subgraphs/id/6wQRC7geo9XYAhckfmfo8kbMRLeWU8KQd3XsJqFKmZLT`,
  );
}

// Legacy export for backward compatibility
export const client = getDefaultClient();

/**
 * Execute a query with retry + circuit breaker.
 * Retries happen inside the breaker window so transient errors
 * are retried before the breaker trips.
 */
export async function resilientQuery<T>(
  chainId: string,
  queryFn: () => Promise<T>,
): Promise<T> {
  const breaker = getBreaker<T>(
    `subgraph:${chainId}`,
    (fn: unknown) => (fn as () => Promise<T>)(),
  );
  return breaker.fire(() =>
    withRetry(queryFn, { maxRetries: 2, label: `subgraph:${chainId}` }),
  ) as Promise<T>;
}
