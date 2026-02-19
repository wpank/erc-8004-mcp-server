import { z } from "zod/v3";
import {
  getAgentWithFeedback,
  computeReputationSummary,
  computeValidationStatus,
} from "../subgraph/queries.js";
import {
  getDisplayName,
  formatDate,
  formatRelativeTime,
} from "../utils/format.js";
import type { ToolResult } from "../types/agent.js";

export const evaluateTrustSchema = z.object({
  agentId: z.string().describe("The agent's subgraph entity ID (e.g., '11155111:1213')"),
});

export type EvaluateTrustInput = z.infer<typeof evaluateTrustSchema>;

export async function handleEvaluateTrust(input: EvaluateTrustInput): Promise<ToolResult> {
  const agent = await getAgentWithFeedback(input.agentId, 100);

  if (!agent) {
    return {
      text: `Agent "${input.agentId}" not found.`,
      structured: { error: "not_found", agentId: input.agentId },
    };
  }

  const name = getDisplayName(agent);
  const reg = agent.registrationFile;
  const reputation = computeReputationSummary(agent);
  const validation = computeValidationStatus(agent);

  const lines: string[] = [];
  lines.push(`# Trust Evaluation for ${name} (ID: ${agent.agentId})`);
  lines.push("");

  // 1. Identity verification
  lines.push("## Identity Verification");
  const hasRegistration = !!reg;
  const isActive = reg?.active ?? false;
  const hasOwner = !!agent.owner;
  const hasENS = !!reg?.ens;
  const hasDID = !!reg?.did;

  lines.push(`Registered: ${hasRegistration ? "Yes" : "No"}`);
  lines.push(`Active: ${isActive ? "Yes" : "No"}`);
  lines.push(`Owner: ${agent.owner}`);
  if (hasENS) lines.push(`ENS: ${reg!.ens}`);
  if (hasDID) lines.push(`DID: ${reg!.did}`);
  lines.push(`Created: ${formatDate(agent.createdAt)} (${formatRelativeTime(agent.createdAt)})`);
  lines.push("");

  // 2. Reputation
  lines.push("## Reputation");
  if (reputation) {
    lines.push(`Average Score: ${reputation.averageScore}/5.0`);
    lines.push(`Total Feedback: ${reputation.totalFeedback}`);
    lines.push(`Trend: ${reputation.recentTrend}`);
    lines.push(`Unique Reviewers: ${reputation.topProviders.length}+`);
  } else {
    lines.push("No reputation data available (no feedback received).");
  }
  lines.push("");

  // 3. Validation
  lines.push("## Validation");
  if (validation) {
    lines.push(`Validated: ${validation.validated ? "Yes" : "No"}`);
    if (validation.method) lines.push(`Method: ${validation.method}`);
    if (validation.validationScore) lines.push(`Score: ${validation.validationScore}`);
  } else {
    lines.push("No validation data available.");
  }
  lines.push("");

  // 4. Trust assessment
  lines.push("## Trust Assessment");

  let trustLevel: "high" | "medium" | "low" | "insufficient_data";
  const evidence: string[] = [];

  if (!hasRegistration || !isActive) {
    trustLevel = "low";
    evidence.push("Agent is not registered or not active");
  } else {
    let score = 0;
    // Identity signals
    if (hasRegistration) score += 1;
    if (isActive) score += 1;
    if (hasENS) score += 1;
    if (hasDID) score += 1;

    // Reputation signals
    if (reputation) {
      const avgScore = parseFloat(reputation.averageScore);
      if (avgScore >= 4.0) { score += 2; evidence.push(`High average rating (${reputation.averageScore}/5.0)`); }
      else if (avgScore >= 3.0) { score += 1; evidence.push(`Moderate rating (${reputation.averageScore}/5.0)`); }
      else { evidence.push(`Low rating (${reputation.averageScore}/5.0)`); }

      const total = parseInt(reputation.totalFeedback);
      if (total >= 10) { score += 1; evidence.push(`${total} feedback entries`); }

      if (reputation.recentTrend === "improving") { score += 1; evidence.push("Improving trend"); }
      else if (reputation.recentTrend === "declining") { evidence.push("Declining trend"); }
    } else {
      evidence.push("No feedback data");
    }

    // Validation signals
    if (validation?.validated) { score += 2; evidence.push(`Validated via ${validation.method}`); }

    if (score >= 7) trustLevel = "high";
    else if (score >= 4) trustLevel = "medium";
    else if (reputation || validation?.validated) trustLevel = "low";
    else trustLevel = "insufficient_data";
  }

  const trustLabels = {
    high: "HIGH — This agent has strong identity, reputation, and validation signals.",
    medium: "MEDIUM — This agent has some trust signals but not comprehensive coverage.",
    low: "LOW — This agent has weak trust signals. Exercise caution.",
    insufficient_data: "INSUFFICIENT DATA — Not enough information to evaluate trust.",
  };

  lines.push(`Trust Level: ${trustLabels[trustLevel]}`);
  lines.push("");

  if (evidence.length > 0) {
    lines.push("### Evidence");
    for (const e of evidence) {
      lines.push(`- ${e}`);
    }
  }

  return {
    text: lines.join("\n"),
    structured: {
      agentId: agent.agentId,
      name,
      trustLevel,
      evidence,
      identity: {
        registered: hasRegistration,
        active: isActive,
        owner: agent.owner,
        ens: reg?.ens ?? null,
        did: reg?.did ?? null,
      },
      reputation,
      validation,
    },
  };
}
