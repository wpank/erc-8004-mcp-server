import { z } from "zod";
import { getAgents } from "../subgraph/queries.js";
import { getDisplayName, truncateAddress, getProtocols } from "../utils/format.js";

export const listAgentsSchema = z.object({
  page: z
    .number()
    .int()
    .min(1)
    .default(1)
    .describe("Page number (1-based, default: 1)"),
  pageSize: z
    .number()
    .int()
    .min(1)
    .max(100)
    .default(20)
    .describe("Number of agents per page (default: 20, max: 100)"),
  sortBy: z
    .enum(["createdAt", "updatedAt", "totalFeedback", "lastActivity"])
    .default("createdAt")
    .describe("Field to sort by (default: createdAt)"),
  sortDirection: z
    .enum(["asc", "desc"])
    .default("desc")
    .describe("Sort direction (default: desc)"),
  protocol: z
    .enum(["mcp", "a2a"])
    .optional()
    .describe("Filter by protocol support: 'mcp' or 'a2a'"),
});

export type ListAgentsInput = z.infer<typeof listAgentsSchema>;

export async function handleListAgents(input: ListAgentsInput): Promise<string> {
  const skip = (input.page - 1) * input.pageSize;

  const agents = await getAgents({
    first: input.pageSize,
    skip,
    orderBy: input.sortBy,
    orderDirection: input.sortDirection,
    protocol: input.protocol,
  });

  if (agents.length === 0) {
    return `No agents found on page ${input.page}${input.protocol ? ` with ${input.protocol.toUpperCase()} support` : ""}.`;
  }

  const lines: string[] = [
    `Agents (Page ${input.page}, sorted by ${input.sortBy} ${input.sortDirection})${input.protocol ? ` — ${input.protocol.toUpperCase()} only` : ""}:`,
    "",
  ];

  for (const agent of agents) {
    const name = getDisplayName(agent);
    const protocols = getProtocols(agent).join(", ");
    const description = agent.registrationFile?.description
      ? agent.registrationFile.description.slice(0, 100) +
        (agent.registrationFile.description.length > 100 ? "..." : "")
      : "No description";

    lines.push(`- ${name} (ID: ${agent.agentId})`);
    lines.push(`  Owner: ${truncateAddress(agent.owner)} | Protocols: ${protocols} | Feedback: ${agent.totalFeedback}`);
    lines.push(`  ${description}`);
    lines.push("");
  }

  if (agents.length === input.pageSize) {
    lines.push(`Showing ${agents.length} results. Use page=${input.page + 1} for more.`);
  }

  return lines.join("\n");
}
