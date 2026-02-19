import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod/v3";

export function registerFindAgentPrompt(server: McpServer) {
  server.prompt(
    "erc8004_find_agent_for_task",
    "Given a task description, find and recommend the best-suited registered agents based on their services, reputation, and domain tags.",
    {
      task: z.string().describe("Description of the task you need an agent for"),
      protocol: z.string().optional().describe("Preferred protocol: 'mcp' or 'a2a'"),
    },
    async ({ task, protocol }) => {
      const protocolFilter = protocol ? ` with protocol="${protocol}"` : "";

      return {
        messages: [
          {
            role: "user" as const,
            content: {
              type: "text" as const,
              text: `I need to find the best ERC-8004 registered agent for the following task:

"${task}"

Please help me find suitable agents by:

1. Use \`erc8004_search_agents\` to search for agents related to this task${protocolFilter}. Try multiple relevant search terms based on the task description.
2. Use \`erc8004_list_agents\` sorted by totalFeedback (desc) to find highly-rated agents${protocolFilter}.
3. For the top 3-5 candidates, use \`erc8004_get_agent\` and \`erc8004_get_reputation_summary\` to evaluate each one.

Then recommend the best agent(s) for this task, considering:
- **Relevance**: Does the agent's description and services match the task?
- **Reputation**: What is the agent's average score and feedback count?
- **Capabilities**: What tools/skills does the agent offer?
- **Activity**: Is the agent actively maintained?
- **Trust**: Is the agent validated and trustworthy?

Provide a ranked recommendation with justification for each suggested agent.`,
            },
          },
        ],
      };
    },
  );
}
