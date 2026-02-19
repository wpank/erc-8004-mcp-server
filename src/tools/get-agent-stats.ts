import { z } from "zod/v3";
import { getAgentWithFeedback } from "../subgraph/queries.js";
import {
  getDisplayName,
  formatFeedbackScore,
  formatRelativeTime,
} from "../utils/format.js";
import type { ToolResult } from "../types/agent.js";

export const getAgentStatsSchema = z.object({
  agentId: z.string().describe("The agent's ID (the subgraph entity ID, e.g., '11155111:1213')"),
});

export type GetAgentStatsInput = z.infer<typeof getAgentStatsSchema>;

export async function handleGetAgentStats(
  input: GetAgentStatsInput
): Promise<ToolResult> {
  const agent = await getAgentWithFeedback(input.agentId, 100);

  if (!agent) {
    return {
      text: `Agent "${input.agentId}" not found.`,
      structured: { error: "not_found", agentId: input.agentId },
    };
  }

  const name = getDisplayName(agent);
  const stats = agent.stats;
  const lines: string[] = [];

  lines.push(`# Statistics for ${name} (ID: ${agent.agentId})`);
  lines.push("");

  // Engagement metrics
  lines.push("## Engagement Metrics");
  lines.push(`Total Feedback: ${stats?.totalFeedback ?? agent.totalFeedback}`);
  lines.push(`Total Validations: ${stats?.totalValidations ?? "0"}`);
  lines.push(`Completed Validations: ${stats?.completedValidations ?? "0"}`);
  if (stats?.lastActivity && stats.lastActivity !== "0") {
    lines.push(`Last Activity: ${formatRelativeTime(stats.lastActivity)}`);
  }
  lines.push("");

  // Score metrics
  lines.push("## Score Metrics");
  if (stats) {
    lines.push(`Average Feedback Score: ${formatFeedbackScore(stats.averageFeedbackValue)}`);
    lines.push(`Average Validation Score: ${stats.averageValidationScore}`);
  } else {
    lines.push("No score data available.");
  }
  lines.push("");

  // Feedback tag analysis & score distribution
  const tagCounts: Record<string, number> = {};
  let totalScore = 0;
  let scoreCount = 0;
  const buckets: Record<string, number> = { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0 };

  if (agent.feedback.length > 0) {
    for (const fb of agent.feedback) {
      if (fb.tag1) tagCounts[fb.tag1] = (tagCounts[fb.tag1] || 0) + 1;
      if (fb.tag2) tagCounts[fb.tag2] = (tagCounts[fb.tag2] || 0) + 1;
      const val = parseInt(fb.value);
      if (!isNaN(val)) {
        totalScore += val;
        scoreCount++;
        const bucket = Math.min(5, Math.max(1, Math.ceil(val / 100)));
        buckets[String(bucket)]++;
      }
    }

    lines.push("## Feedback Tag Analysis");
    if (Object.keys(tagCounts).length > 0) {
      const sortedTags = Object.entries(tagCounts).sort((a, b) => b[1] - a[1]);
      for (const [tag, count] of sortedTags) {
        lines.push(`- ${tag}: ${count} occurrence${count !== 1 ? "s" : ""}`);
      }
    } else {
      lines.push("No tags found in feedback entries.");
    }
    lines.push("");

    lines.push("## Score Distribution");
    for (let i = 5; i >= 1; i--) {
      const count = buckets[String(i)];
      const bar = "\u2588".repeat(count);
      lines.push(`${i} star: ${bar} (${count})`);
    }
    lines.push("");
    if (scoreCount > 0) {
      lines.push(`Computed average: ${(totalScore / scoreCount / 100).toFixed(1)}/5.0 across ${scoreCount} ratings`);
    }
  } else {
    lines.push("## Feedback Analysis");
    lines.push("No feedback entries to analyze.");
  }

  return {
    text: lines.join("\n"),
    structured: {
      agentId: agent.agentId,
      name,
      stats: stats
        ? {
            totalFeedback: stats.totalFeedback,
            averageFeedbackValue: stats.averageFeedbackValue,
            averageValidationScore: stats.averageValidationScore,
            totalValidations: stats.totalValidations,
            completedValidations: stats.completedValidations,
            lastActivity: stats.lastActivity,
          }
        : null,
      tagAnalysis: tagCounts,
      scoreDistribution: buckets,
      computedAverage: scoreCount > 0 ? (totalScore / scoreCount / 100).toFixed(1) : null,
      feedbackCount: agent.feedback.length,
    },
  };
}
