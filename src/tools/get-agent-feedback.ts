import { z } from "zod";
import { getAgentWithFeedback } from "../subgraph/queries.js";
import {
  getDisplayName,
  truncateAddress,
  formatDateTime,
  formatRelativeTime,
} from "../utils/format.js";

export const getAgentFeedbackSchema = z.object({
  agentId: z.string().describe("The agent's ID (the subgraph entity ID, e.g., '11155111:1213')"),
  limit: z
    .number()
    .int()
    .min(1)
    .max(100)
    .default(50)
    .describe("Maximum number of feedback entries to return (default: 50)"),
});

export type GetAgentFeedbackInput = z.infer<typeof getAgentFeedbackSchema>;

export async function handleGetAgentFeedback(
  input: GetAgentFeedbackInput
): Promise<string> {
  const agent = await getAgentWithFeedback(input.agentId, input.limit);

  if (!agent) {
    return `Agent "${input.agentId}" not found.`;
  }

  const name = getDisplayName(agent);

  if (agent.feedback.length === 0) {
    return `No feedback yet for ${name} (ID: ${agent.agentId}).\nThis agent hasn't received any reviews from users.`;
  }

  const lines: string[] = [
    `# Feedback for ${name} (ID: ${agent.agentId})`,
    `Total: ${agent.totalFeedback} feedback entries | Showing: ${agent.feedback.length}`,
    "",
  ];

  for (let i = 0; i < agent.feedback.length; i++) {
    const fb = agent.feedback[i];
    const tags = [fb.tag1, fb.tag2].filter(Boolean);

    lines.push(`## Feedback #${i + 1}`);
    lines.push(`Score: ${fb.value}`);
    lines.push(`From: ${fb.clientAddress}`);
    lines.push(`Date: ${formatDateTime(fb.createdAt)} (${formatRelativeTime(fb.createdAt)})`);

    if (tags.length > 0) {
      lines.push(`Tags: ${tags.join(", ")}`);
    }

    if (fb.feedbackFile) {
      if (fb.feedbackFile.text) {
        lines.push(`Review: "${fb.feedbackFile.text}"`);
      }
      if (fb.feedbackFile.mcpTool) {
        lines.push(`MCP Tool: ${fb.feedbackFile.mcpTool}`);
      }
      if (fb.feedbackFile.mcpPrompt) {
        lines.push(`MCP Prompt: ${fb.feedbackFile.mcpPrompt}`);
      }
      if (fb.feedbackFile.mcpResource) {
        lines.push(`MCP Resource: ${fb.feedbackFile.mcpResource}`);
      }
      if (fb.feedbackFile.a2aSkills.length > 0) {
        lines.push(`A2A Skills: ${fb.feedbackFile.a2aSkills.join(", ")}`);
      }
      if (fb.feedbackFile.a2aContextId) {
        lines.push(`A2A Context ID: ${fb.feedbackFile.a2aContextId}`);
      }
      if (fb.feedbackFile.a2aTaskId) {
        lines.push(`A2A Task ID: ${fb.feedbackFile.a2aTaskId}`);
      }
    }
    lines.push("");
  }

  return lines.join("\n");
}
