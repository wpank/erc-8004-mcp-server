import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod/v3";

export function registerEvaluateTrustPrompt(server: McpServer) {
  server.prompt(
    "erc8004_evaluate_trustworthiness",
    "Evaluate an agent's trustworthiness based on on-chain identity, reputation history, and validation status.",
    { agentId: z.string().describe("The agent's subgraph entity ID (e.g., '11155111:1213')") },
    async ({ agentId }) => {
      return {
        messages: [
          {
            role: "user" as const,
            content: {
              type: "text" as const,
              text: `Please evaluate the trustworthiness of the ERC-8004 agent with ID "${agentId}". Follow these steps:

1. First, use the \`erc8004_get_agent\` tool to get the agent's full profile and identity information.
2. Then, use the \`erc8004_get_reputation_summary\` tool to get the agent's reputation data.
3. Next, use the \`erc8004_get_validation_status\` tool to check the agent's validation status.
4. Finally, use the \`erc8004_evaluate_agent_trust\` tool for a composite trust evaluation.

After gathering all this data, provide a comprehensive trust assessment that covers:
- **Identity**: Is the agent registered and active? Does it have verified identities (ENS, DID)?
- **Reputation**: What is the average score? How many reviews? Is the trend improving or declining?
- **Validation**: Has the agent been validated? What method was used?
- **Services**: What protocols does the agent support? Are endpoints configured?
- **Overall Trust Level**: HIGH, MEDIUM, LOW, or INSUFFICIENT DATA — with justification.

Be specific and cite data from the tools in your analysis.`,
            },
          },
        ],
      };
    },
  );
}
