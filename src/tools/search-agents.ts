import { z } from "zod";
import { searchAgents } from "../subgraph/queries.js";
import { getDisplayName, truncateAddress, getProtocols } from "../utils/format.js";

export const searchAgentsSchema = z.object({
  query: z.string().describe("Search query to match against agent names (case-insensitive)"),
  protocol: z
    .enum(["mcp", "a2a"])
    .optional()
    .describe("Filter by protocol support: 'mcp' or 'a2a'"),
  limit: z
    .number()
    .int()
    .min(1)
    .max(100)
    .default(20)
    .describe("Maximum number of results to return (default: 20)"),
});

export type SearchAgentsInput = z.infer<typeof searchAgentsSchema>;

export async function handleSearchAgents(input: SearchAgentsInput): Promise<string> {
  const agents = await searchAgents({
    query: input.query,
    first: input.limit,
    protocol: input.protocol,
  });

  if (agents.length === 0) {
    return `No agents found matching "${input.query}"${input.protocol ? ` with ${input.protocol.toUpperCase()} support` : ""}.`;
  }

  const lines: string[] = [
    `Found ${agents.length} agent${agents.length !== 1 ? "s" : ""} matching "${input.query}"${input.protocol ? ` (${input.protocol.toUpperCase()} only)` : ""}:`,
    "",
  ];

  for (const agent of agents) {
    const name = getDisplayName(agent);
    const protocols = getProtocols(agent).join(", ");
    const description = agent.registrationFile?.description
      ? agent.registrationFile.description.slice(0, 120) +
        (agent.registrationFile.description.length > 120 ? "..." : "")
      : "No description";

    lines.push(`- ${name} (ID: ${agent.agentId})`);
    lines.push(`  Owner: ${truncateAddress(agent.owner)} | Protocols: ${protocols}`);
    lines.push(`  Feedback: ${agent.totalFeedback} | Active: ${agent.registrationFile?.active ?? "unknown"}`);
    lines.push(`  ${description}`);
    lines.push("");
  }

  return lines.join("\n");
}
