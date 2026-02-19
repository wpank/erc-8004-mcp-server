import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { getAllChainConfigs } from "../config/chains.js";

const KNOWN_TAGS: Record<string, string> = {
  "quality": "Overall quality of the agent's output",
  "accuracy": "Factual correctness and precision",
  "speed": "Response time and throughput",
  "reliability": "Consistency and uptime",
  "helpfulness": "Usefulness and relevance of responses",
  "safety": "Adherence to safety guidelines",
  "creativity": "Originality and creative problem solving",
  "technical": "Technical depth and expertise",
  "communication": "Clarity and effectiveness of communication",
  "cost-effective": "Value for money / resource efficiency",
};

export function registerReferenceDataResources(server: McpServer) {
  // Supported chains configuration
  server.resource(
    "config-chains",
    "erc8004://config/chains",
    async (uri) => {
      const chains = getAllChainConfigs();
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: "application/json" as const,
            text: JSON.stringify(
              {
                chains: chains.map((c) => ({
                  chainId: c.chainId,
                  name: c.name,
                  enabled: c.enabled,
                  subgraphUrl: c.subgraphUrl.replace(/api\/[^/]+\//, "api/***/"),
                })),
              },
              null,
              2,
            ),
          },
        ],
      };
    },
  );

  // Registry contract addresses per chain
  server.resource(
    "config-contracts",
    "erc8004://config/contracts",
    async (uri) => {
      const chains = getAllChainConfigs();
      const contracts = chains
        .filter((c) => c.enabled)
        .map((c) => ({
          chainId: c.chainId,
          name: c.name,
          contracts: c.contracts,
        }));

      return {
        contents: [
          {
            uri: uri.href,
            mimeType: "application/json" as const,
            text: JSON.stringify({ contracts }, null, 2),
          },
        ],
      };
    },
  );

  // Known feedback tags and descriptions
  server.resource(
    "config-tags",
    "erc8004://config/tags",
    async (uri) => {
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: "application/json" as const,
            text: JSON.stringify({ tags: KNOWN_TAGS }, null, 2),
          },
        ],
      };
    },
  );
}
