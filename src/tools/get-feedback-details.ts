import { z } from "zod/v3";
import {
  getAgentWithFeedback,
  getAgentWithFeedbackIncludingRevoked,
} from "../subgraph/queries.js";
import {
  getDisplayName,
  formatDateTime,
  formatRelativeTime,
} from "../utils/format.js";
import type { ToolResult } from "../types/agent.js";

export const getFeedbackDetailsSchema = z.object({
  agentId: z.string().describe("The agent's subgraph entity ID (e.g., '11155111:1213')"),
  limit: z
    .number()
    .int()
    .min(1)
    .max(100)
    .default(50)
    .describe("Maximum number of feedback records (default: 50)"),
  includeRevoked: z
    .boolean()
    .default(false)
    .describe("Include revoked feedback entries (default: false)"),
});

export type GetFeedbackDetailsInput = z.infer<typeof getFeedbackDetailsSchema>;

export async function handleGetFeedbackDetails(
  input: GetFeedbackDetailsInput,
): Promise<ToolResult> {
  const agent = input.includeRevoked
    ? await getAgentWithFeedbackIncludingRevoked(input.agentId, input.limit)
    : await getAgentWithFeedback(input.agentId, input.limit);

  if (!agent) {
    return {
      text: `Agent "${input.agentId}" not found.`,
      structured: { error: "not_found", agentId: input.agentId },
    };
  }

  const name = getDisplayName(agent);

  if (agent.feedback.length === 0) {
    return {
      text: `No feedback yet for ${name} (ID: ${agent.agentId}).`,
      structured: {
        agentId: agent.agentId,
        name,
        feedback: [],
        totalFeedback: 0,
      },
    };
  }

  const lines: string[] = [
    `# Detailed Feedback for ${name} (ID: ${agent.agentId})`,
    `Total: ${agent.totalFeedback} | Showing: ${agent.feedback.length}${input.includeRevoked ? " (including revoked)" : ""}`,
    "",
  ];

  const structuredFeedback: Array<Record<string, unknown>> = [];

  for (let i = 0; i < agent.feedback.length; i++) {
    const fb = agent.feedback[i];
    const tags = [fb.tag1, fb.tag2].filter(Boolean);
    const isRevoked = fb.revoked;

    lines.push(`## Feedback #${i + 1}${isRevoked ? " [REVOKED]" : ""}`);
    lines.push(`Score: ${fb.value} (${(parseInt(fb.value) / 100).toFixed(1)}/5.0)`);
    lines.push(`From: ${fb.clientAddress}`);
    lines.push(`Date: ${formatDateTime(fb.createdAt)} (${formatRelativeTime(fb.createdAt)})`);
    if (isRevoked) lines.push("Status: REVOKED");

    if (tags.length > 0) {
      lines.push(`Tags: ${tags.join(", ")}`);
    }

    if (fb.feedbackFile) {
      if (fb.feedbackFile.text) {
        lines.push(`Review: "${fb.feedbackFile.text}"`);
      }
      if (fb.feedbackFile.mcpTool) lines.push(`MCP Tool: ${fb.feedbackFile.mcpTool}`);
      if (fb.feedbackFile.mcpPrompt) lines.push(`MCP Prompt: ${fb.feedbackFile.mcpPrompt}`);
      if (fb.feedbackFile.mcpResource) lines.push(`MCP Resource: ${fb.feedbackFile.mcpResource}`);
      if (fb.feedbackFile.a2aSkills.length > 0) {
        lines.push(`A2A Skills: ${fb.feedbackFile.a2aSkills.join(", ")}`);
      }
      if (fb.feedbackFile.a2aContextId) lines.push(`A2A Context ID: ${fb.feedbackFile.a2aContextId}`);
      if (fb.feedbackFile.a2aTaskId) lines.push(`A2A Task ID: ${fb.feedbackFile.a2aTaskId}`);
    }
    lines.push("");

    structuredFeedback.push({
      id: fb.id,
      value: fb.value,
      normalizedScore: (parseInt(fb.value) / 100).toFixed(1),
      clientAddress: fb.clientAddress,
      createdAt: fb.createdAt,
      revoked: isRevoked,
      tags,
      feedbackFile: fb.feedbackFile,
    });
  }

  return {
    text: lines.join("\n"),
    structured: {
      agentId: agent.agentId,
      name,
      totalFeedback: agent.totalFeedback,
      feedback: structuredFeedback,
    },
  };
}
