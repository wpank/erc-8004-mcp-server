import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod/v3";

export function registerCompareAgentsPrompt(server: McpServer) {
  server.prompt(
    "erc8004_compare_agents",
    "Compare two or more agents by reputation score, validation status, service capabilities, and activity metrics.",
    { agentIds: z.string().describe("Comma-separated list of agent IDs to compare (e.g., '11155111:1213,11155111:1214')") },
    async ({ agentIds }) => {
      const ids = agentIds.split(",").map((id) => id.trim()).filter(Boolean);

      const toolCalls = ids.map((id) => `- \`erc8004_get_agent\` with agentId="${id}"
- \`erc8004_get_reputation_summary\` with agentId="${id}"
- \`erc8004_get_agent_stats\` with agentId="${id}"`).join("\n");

      return {
        messages: [
          {
            role: "user" as const,
            content: {
              type: "text" as const,
              text: `Please compare the following ERC-8004 agents: ${ids.join(", ")}

For each agent, gather data using these tools:
${toolCalls}

Then provide a comparison table and analysis covering:
- **Identity**: Registration status, owner, ENS/DID
- **Reputation**: Average score, total feedback, trend
- **Validation**: Validation status and method
- **Services**: Protocols supported (MCP, A2A), number of tools/skills
- **Activity**: Last activity, creation date, feedback frequency
- **Overall Ranking**: Which agent is most trustworthy and why

Present the comparison in a clear table format, followed by a detailed analysis of each agent's strengths and weaknesses relative to the others.`,
            },
          },
        ],
      };
    },
  );
}
