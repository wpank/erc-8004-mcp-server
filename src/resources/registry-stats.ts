import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import { getRegistryStats, getRecentAgents } from "../subgraph/queries.js";
import { getDisplayName, formatRelativeTime } from "../utils/format.js";
import { getEnabledChains, getChainConfig } from "../config/chains.js";

export function registerRegistryStatsResources(server: McpServer) {
  // Global registry statistics
  server.resource(
    "registry-stats",
    "erc8004://registry/stats",
    async (uri) => {
      const stats = await getRegistryStats();
      const chains = getEnabledChains().map((id) => {
        const config = getChainConfig(id);
        return {
          chainId: id,
          name: config?.name ?? id,
          agentCount: stats.chains[id] ?? 0,
        };
      });

      return {
        contents: [
          {
            uri: uri.href,
            mimeType: "application/json" as const,
            text: JSON.stringify(
              {
                totalAgents: stats.totalAgents,
                activeAgents: stats.activeAgents,
                protocols: stats.protocols,
                chains,
              },
              null,
              2,
            ),
          },
        ],
      };
    },
  );

  // Per-chain registry statistics
  server.resource(
    "registry-stats-chain",
    new ResourceTemplate("erc8004://registry/stats/{chainId}", { list: undefined }),
    async (uri, { chainId }) => {
      const id = chainId as string;
      const config = getChainConfig(id);
      const stats = await getRegistryStats();

      return {
        contents: [
          {
            uri: uri.href,
            mimeType: "application/json" as const,
            text: JSON.stringify(
              {
                chainId: id,
                name: config?.name ?? id,
                agentCount: stats.chains[id] ?? 0,
                totalAgents: stats.totalAgents,
              },
              null,
              2,
            ),
          },
        ],
      };
    },
  );

  // Recently registered or updated agents
  server.resource(
    "registry-recent",
    "erc8004://registry/recent",
    async (uri) => {
      const agents = await getRecentAgents(20);
      const recent = agents.map((agent) => ({
        agentId: agent.agentId,
        chainId: agent.chainId,
        name: getDisplayName(agent),
        createdAt: agent.createdAt,
        relativeTime: formatRelativeTime(agent.createdAt),
        active: agent.registrationFile?.active ?? null,
      }));

      return {
        contents: [
          {
            uri: uri.href,
            mimeType: "application/json" as const,
            text: JSON.stringify({ recent }, null, 2),
          },
        ],
      };
    },
  );
}
