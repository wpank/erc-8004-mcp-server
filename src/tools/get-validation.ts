import { z } from "zod/v3";
import { getAgentWithFeedback, computeValidationStatus } from "../subgraph/queries.js";
import { getDisplayName, formatDate, formatRelativeTime } from "../utils/format.js";
import type { ToolResult } from "../types/agent.js";

export const getValidationSchema = z.object({
  agentId: z.string().describe("The agent's subgraph entity ID (e.g., '11155111:1213')"),
});

export type GetValidationInput = z.infer<typeof getValidationSchema>;

export async function handleGetValidation(input: GetValidationInput): Promise<ToolResult> {
  const agent = await getAgentWithFeedback(input.agentId, 10);

  if (!agent) {
    return {
      text: `Agent "${input.agentId}" not found.`,
      structured: { error: "not_found", agentId: input.agentId },
    };
  }

  const name = getDisplayName(agent);
  const validation = computeValidationStatus(agent);

  const lines: string[] = [];
  lines.push(`# Validation Status for ${name} (ID: ${agent.agentId})`);
  lines.push("");

  lines.push("## Status");
  lines.push(`Validated: ${validation.validated ? "Yes" : "No"}`);
  lines.push(`Method: ${validation.method ?? "None"}`);

  if (validation.lastValidated) {
    lines.push(`Last Validated: ${formatDate(validation.lastValidated)} (${formatRelativeTime(validation.lastValidated)})`);
  }
  if (validation.validationScore) {
    lines.push(`Validation Score: ${validation.validationScore}`);
  }
  lines.push("");

  // Stats summary
  if (agent.stats) {
    lines.push("## Validation Metrics");
    lines.push(`Total Validations: ${agent.stats.totalValidations}`);
    lines.push(`Completed Validations: ${agent.stats.completedValidations}`);
    lines.push(`Average Validation Score: ${agent.stats.averageValidationScore}`);
    lines.push("");
  }

  // Supported trusts
  const trusts = agent.registrationFile?.supportedTrusts || [];
  if (trusts.length > 0) {
    lines.push("## Supported Trust Methods");
    for (const trust of trusts) {
      lines.push(`- ${trust}`);
    }
    lines.push("");
  }

  return {
    text: lines.join("\n"),
    structured: {
      agentId: agent.agentId,
      name,
      validation,
      stats: agent.stats
        ? {
            totalValidations: agent.stats.totalValidations,
            completedValidations: agent.stats.completedValidations,
            averageValidationScore: agent.stats.averageValidationScore,
          }
        : null,
      supportedTrusts: trusts,
    },
  };
}
