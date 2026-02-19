import { z } from "zod/v3";
import { searchAgents } from "../subgraph/queries.js";
import { getDisplayName, truncateAddress, getProtocols } from "../utils/format.js";
import type { ToolResult } from "../types/agent.js";

export const searchAgentsSchema = z.object({
  query: z.string().describe("Search query to match against agent names (case-insensitive)"),
  protocol: z
    .enum(["mcp", "a2a"])
    .optional()
    .describe("Filter by protocol support: 'mcp' or 'a2a'"),
  chain: z
    .string()
    .optional()
    .describe("Filter by chain ID (e.g., '1' for mainnet, '137' for Polygon)"),
  limit: z
    .number()
    .int()
    .min(1)
    .max(100)
    .default(20)
    .describe("Maximum number of results to return (default: 20)"),
});

export type SearchAgentsInput = z.infer<typeof searchAgentsSchema>;

export async function handleSearchAgents(input: SearchAgentsInput): Promise<ToolResult> {
  const agents = await searchAgents({
    query: input.query,
    first: input.limit,
    protocol: input.protocol,
    chain: input.chain,
  });

  if (agents.length === 0) {
    const text = `No agents found matching "${input.query}"${input.protocol ? ` with ${input.protocol.toUpperCase()} support` : ""}${input.chain ? ` on chain ${input.chain}` : ""}.`;
    return {
      text,
      structured: { query: input.query, results: [], count: 0 },
    };
  }

  const lines: string[] = [
    `Found ${agents.length} agent${agents.length !== 1 ? "s" : ""} matching "${input.query}"${input.protocol ? ` (${input.protocol.toUpperCase()} only)` : ""}${input.chain ? ` on chain ${input.chain}` : ""}:`,
    "",
  ];

  const structuredResults: Array<Record<string, unknown>> = [];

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

  return {
    text: lines.join("\n"),
    structured: {
      query: input.query,
      count: agents.length,
      results: structuredResults,
    },
  };
}
