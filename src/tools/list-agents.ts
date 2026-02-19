import { z } from "zod/v3";
import { getAgents } from "../subgraph/queries.js";
import { getDisplayName, truncateAddress, getProtocols } from "../utils/format.js";
import type { ToolResult } from "../types/agent.js";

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
  chain: z
    .string()
    .optional()
    .describe("Filter by chain ID (e.g., '1' for mainnet, '137' for Polygon)"),
});

export type ListAgentsInput = z.infer<typeof listAgentsSchema>;

export async function handleListAgents(input: ListAgentsInput): Promise<ToolResult> {
  const skip = (input.page - 1) * input.pageSize;

  const agents = await getAgents({
    first: input.pageSize,
    skip,
    orderBy: input.sortBy,
    orderDirection: input.sortDirection,
    protocol: input.protocol,
    chain: input.chain,
  });

  if (agents.length === 0) {
    const text = `No agents found on page ${input.page}${input.protocol ? ` with ${input.protocol.toUpperCase()} support` : ""}${input.chain ? ` on chain ${input.chain}` : ""}.`;
    return {
      text,
      structured: { page: input.page, results: [], count: 0 },
    };
  }

  const lines: string[] = [
    `Agents (Page ${input.page}, sorted by ${input.sortBy} ${input.sortDirection})${input.protocol ? ` — ${input.protocol.toUpperCase()} only` : ""}${input.chain ? ` — Chain ${input.chain}` : ""}:`,
    "",
  ];

  const structuredResults: Array<Record<string, unknown>> = [];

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

    structuredResults.push({
      id: agent.id,
      agentId: agent.agentId,
      chainId: agent.chainId,
      name,
      owner: agent.owner,
      protocols: getProtocols(agent),
      totalFeedback: agent.totalFeedback,
      active: agent.registrationFile?.active ?? null,
      description: agent.registrationFile?.description ?? null,
    });
  }

  if (agents.length === input.pageSize) {
    lines.push(`Showing ${agents.length} results. Use page=${input.page + 1} for more.`);
  }

  return {
    text: lines.join("\n"),
    structured: {
      page: input.page,
      pageSize: input.pageSize,
      count: agents.length,
      hasMore: agents.length === input.pageSize,
      results: structuredResults,
    },
  };
}
