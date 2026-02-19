import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod/v3";

export function registerAuditFeedbackPrompt(server: McpServer) {
  server.prompt(
    "erc8004_audit_agent_feedback",
    "Analyze an agent's feedback history for patterns, anomalies, and overall sentiment trends.",
    { agentId: z.string().describe("The agent's subgraph entity ID (e.g., '11155111:1213')") },
    async ({ agentId }) => {
      return {
        messages: [
          {
            role: "user" as const,
            content: {
              type: "text" as const,
              text: `Please perform a comprehensive audit of the feedback history for ERC-8004 agent "${agentId}".

1. Use \`erc8004_get_feedback_details\` with agentId="${agentId}" and limit=100 to get all feedback.
2. Use \`erc8004_get_feedback_details\` with includeRevoked=true to also see revoked feedback.
3. Use \`erc8004_get_agent_stats\` with agentId="${agentId}" for statistical summary.
4. Use \`erc8004_get_reputation_summary\` with agentId="${agentId}" for reputation context.

Then analyze the feedback data for:

**Patterns:**
- Common tags and their frequency
- Score distribution over time — are scores improving or declining?
- Which MCP tools or A2A skills get the most feedback?

**Anomalies:**
- Unusual scoring patterns (e.g., many 5-star or 1-star reviews in quick succession)
- Suspicious reviewer addresses (same address giving many reviews)
- Revoked feedback — how much was revoked and does it suggest manipulation?

**Sentiment:**
- Overall sentiment from review text
- Key themes in positive vs negative feedback
- Constructive criticism vs spam

Provide a detailed audit report with data-backed findings and any red flags.`,
            },
          },
        ],
      };
    },
  );
}
