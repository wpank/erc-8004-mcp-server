import { z } from "zod";
import { getAgentWithFeedback } from "../subgraph/queries.js";
import {
  getDisplayName,
  truncateAddress,
  getProtocols,
  formatDate,
  formatRelativeTime,
  formatFeedbackScore,
} from "../utils/format.js";

export const getAgentSchema = z.object({
  agentId: z.string().describe("The agent's ID (the subgraph entity ID, e.g., '11155111:1213')"),
});

export type GetAgentInput = z.infer<typeof getAgentSchema>;

export async function handleGetAgent(input: GetAgentInput): Promise<string> {
  const agent = await getAgentWithFeedback(input.agentId, 5);

  if (!agent) {
    return `Agent "${input.agentId}" not found.`;
  }

  const name = getDisplayName(agent);
  const protocols = getProtocols(agent);
  const reg = agent.registrationFile;

  const lines: string[] = [];

  // Header
  lines.push(`# ${name}`);
  lines.push("");

  // Contract state
  lines.push("## Contract State");
  lines.push(`Agent ID: ${agent.agentId}`);
  lines.push(`Chain ID: ${agent.chainId}`);
  lines.push(`Owner: ${agent.owner}`);
  if (agent.operators.length > 0) {
    lines.push(`Operators: ${agent.operators.join(", ")}`);
  }
  lines.push(`Agent URI: ${agent.agentURI ?? "none"}`);
  lines.push(`Status: ${reg?.active ? "Active" : "Inactive"}`);
  lines.push("");

  // Description
  if (reg?.description) {
    lines.push("## Description");
    lines.push(reg.description);
    lines.push("");
  }

  // Services
  lines.push("## Services");
  if (reg?.mcpEndpoint) {
    lines.push(`- MCP${reg.mcpVersion ? ` v${reg.mcpVersion}` : ""}: ${reg.mcpEndpoint}`);
    if (reg.mcpTools.length > 0)
      lines.push(`  Tools: ${reg.mcpTools.join(", ")}`);
    if (reg.mcpPrompts.length > 0)
      lines.push(`  Prompts: ${reg.mcpPrompts.join(", ")}`);
    if (reg.mcpResources.length > 0)
      lines.push(`  Resources: ${reg.mcpResources.join(", ")}`);
  }
  if (reg?.a2aEndpoint) {
    lines.push(`- A2A${reg.a2aVersion ? ` v${reg.a2aVersion}` : ""}: ${reg.a2aEndpoint}`);
    if (reg.a2aSkills.length > 0)
      lines.push(`  Skills: ${reg.a2aSkills.join(", ")}`);
  }
  if (!reg?.mcpEndpoint && !reg?.a2aEndpoint) {
    lines.push("No standard service endpoints registered.");
  }
  lines.push("");

  // Identity
  if (reg?.ens || reg?.did) {
    lines.push("## Identity");
    if (reg.ens) lines.push(`ENS: ${reg.ens}`);
    if (reg.did) lines.push(`DID: ${reg.did}`);
    lines.push("");
  }

  // Trust / x402
  if (reg?.supportedTrusts && reg.supportedTrusts.length > 0) {
    lines.push(`Supported Trusts: ${reg.supportedTrusts.join(", ")}`);
  }
  if (reg?.x402Support) {
    lines.push("x402 Payment Support: Yes");
  }

  // Statistics summary
  lines.push("## Statistics");
  lines.push(`Total Feedback: ${agent.totalFeedback}`);
  if (agent.stats) {
    lines.push(`Average Feedback Score: ${formatFeedbackScore(agent.stats.averageFeedbackValue)}`);
    lines.push(`Average Validation Score: ${agent.stats.averageValidationScore}`);
    lines.push(`Total Validations: ${agent.stats.totalValidations}`);
    lines.push(`Completed Validations: ${agent.stats.completedValidations}`);
  }
  lines.push("");

  // Timestamps
  lines.push("## Timestamps");
  lines.push(`Created: ${formatDate(agent.createdAt)} (${formatRelativeTime(agent.createdAt)})`);
  lines.push(`Updated: ${formatDate(agent.updatedAt)} (${formatRelativeTime(agent.updatedAt)})`);
  if (agent.lastActivity && agent.lastActivity !== "0") {
    lines.push(`Last Activity: ${formatDate(agent.lastActivity)} (${formatRelativeTime(agent.lastActivity)})`);
  }
  lines.push("");

  // Recent feedback preview
  if (agent.feedback.length > 0) {
    lines.push("## Recent Feedback (preview)");
    for (const fb of agent.feedback.slice(0, 3)) {
      const tags = [fb.tag1, fb.tag2].filter(Boolean).join(", ");
      lines.push(`- Score: ${fb.value} | From: ${truncateAddress(fb.clientAddress)} | ${formatRelativeTime(fb.createdAt)}`);
      if (tags) lines.push(`  Tags: ${tags}`);
      if (fb.feedbackFile?.text)
        lines.push(`  "${fb.feedbackFile.text.slice(0, 150)}${fb.feedbackFile.text.length > 150 ? "..." : ""}"`);
    }
    if (agent.feedback.length > 3) {
      lines.push(`  ...and ${agent.feedback.length - 3} more. Use get_agent_feedback for full list.`);
    }
  }

  return lines.join("\n");
}
