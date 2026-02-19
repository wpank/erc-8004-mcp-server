import { z } from "zod/v3";
import { getAgentWithFeedback, computeReputationSummary } from "../subgraph/queries.js";
import {
  getDisplayName,
  truncateAddress,
  formatFeedbackScore,
} from "../utils/format.js";
import type { ToolResult } from "../types/agent.js";

export const getReputationSchema = z.object({
  agentId: z.string().describe("The agent's subgraph entity ID (e.g., '11155111:1213')"),
});

export type GetReputationInput = z.infer<typeof getReputationSchema>;

export async function handleGetReputation(input: GetReputationInput): Promise<ToolResult> {
  const agent = await getAgentWithFeedback(input.agentId, 100);

  if (!agent) {
    return {
      text: `Agent "${input.agentId}" not found.`,
      structured: { error: "not_found", agentId: input.agentId },
    };
  }

  const name = getDisplayName(agent);
  const reputation = computeReputationSummary(agent);

  if (!reputation) {
    return {
      text: `# Reputation Summary for ${name} (ID: ${agent.agentId})\n\nNo feedback data available — this agent has not received any reviews yet.`,
      structured: {
        agentId: agent.agentId,
        name,
        totalFeedback: 0,
        reputation: null,
      },
    };
  }

  const lines: string[] = [];
  lines.push(`# Reputation Summary for ${name} (ID: ${agent.agentId})`);
  lines.push("");

  // Summary
  lines.push("## Overview");
  lines.push(`Total Feedback: ${reputation.totalFeedback}`);
  lines.push(`Average Score: ${reputation.averageScore}/5.0`);
  lines.push(`Trend: ${reputation.recentTrend}`);
  lines.push("");

  // Tag breakdown
  if (Object.keys(reputation.tagBreakdown).length > 0) {
    lines.push("## Tag Breakdown");
    const sorted = Object.entries(reputation.tagBreakdown).sort((a, b) => b[1] - a[1]);
    for (const [tag, count] of sorted) {
      lines.push(`- ${tag}: ${count} occurrence${count !== 1 ? "s" : ""}`);
    }
    lines.push("");
  }

  // Top providers
  if (reputation.topProviders.length > 0) {
    lines.push("## Top Feedback Providers");
    for (const provider of reputation.topProviders) {
      lines.push(
        `- ${truncateAddress(provider.address)}: ${provider.feedbackCount} review${provider.feedbackCount !== 1 ? "s" : ""}, avg ${provider.averageScore}/5.0`,
      );
    }
    lines.push("");
  }

  return {
    text: lines.join("\n"),
    structured: {
      agentId: agent.agentId,
      name,
      reputation,
    },
  };
}
