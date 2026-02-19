import { z } from "zod/v3";
import { getAgentWithFeedback } from "../subgraph/queries.js";
import { getDisplayName } from "../utils/format.js";
import { fetchOffChainMetadata, flattenMetadata } from "../utils/ipfs.js";
import type { ToolResult } from "../types/agent.js";

export const getAgentMetadataSchema = z.object({
  agentId: z.string().describe("The agent's ID (the subgraph entity ID, e.g., '11155111:1213')"),
});

export type GetAgentMetadataInput = z.infer<typeof getAgentMetadataSchema>;

export async function handleGetAgentMetadata(
  input: GetAgentMetadataInput
): Promise<ToolResult> {
  const agent = await getAgentWithFeedback(input.agentId, 1);

  if (!agent) {
    return {
      text: `Agent "${input.agentId}" not found.`,
      structured: { error: "not_found", agentId: input.agentId },
    };
  }

  const name = getDisplayName(agent);
  const reg = agent.registrationFile;
  const lines: string[] = [];

  lines.push(`# Metadata for ${name} (ID: ${agent.agentId})`);
  lines.push("");

  // On-chain metadata (from subgraph registration file)
  lines.push("## On-Chain Metadata (Subgraph)");
  if (reg) {
    lines.push(`Name: ${reg.name ?? "N/A"}`);
    lines.push(`Description: ${reg.description ?? "N/A"}`);
    lines.push(`Image: ${reg.image ?? "N/A"}`);
    lines.push(`Active: ${reg.active ?? "N/A"}`);
    lines.push(`x402 Support: ${reg.x402Support ?? "N/A"}`);
    if (reg.supportedTrusts.length > 0)
      lines.push(`Supported Trusts: ${reg.supportedTrusts.join(", ")}`);
    if (reg.mcpEndpoint) {
      lines.push(`MCP Endpoint: ${reg.mcpEndpoint}`);
      lines.push(`MCP Version: ${reg.mcpVersion ?? "N/A"}`);
      if (reg.mcpTools.length > 0) lines.push(`MCP Tools: ${reg.mcpTools.join(", ")}`);
      if (reg.mcpPrompts.length > 0) lines.push(`MCP Prompts: ${reg.mcpPrompts.join(", ")}`);
      if (reg.mcpResources.length > 0) lines.push(`MCP Resources: ${reg.mcpResources.join(", ")}`);
    }
    if (reg.a2aEndpoint) {
      lines.push(`A2A Endpoint: ${reg.a2aEndpoint}`);
      lines.push(`A2A Version: ${reg.a2aVersion ?? "N/A"}`);
      if (reg.a2aSkills.length > 0) lines.push(`A2A Skills: ${reg.a2aSkills.join(", ")}`);
    }
    if (reg.ens) lines.push(`ENS: ${reg.ens}`);
    if (reg.did) lines.push(`DID: ${reg.did}`);
  } else {
    lines.push("No on-chain registration file found.");
  }
  lines.push("");

  // Off-chain metadata (from IPFS)
  let offChainMetadata: Record<string, unknown> | null = null;

  lines.push("## Off-Chain Metadata (IPFS)");
  if (agent.agentURI) {
    lines.push(`Agent URI: ${agent.agentURI}`);
    lines.push("");

    try {
      const metadata = await fetchOffChainMetadata(agent.agentURI);
      offChainMetadata = metadata as Record<string, unknown>;

      // Show raw JSON summary
      lines.push("### Parsed Metadata");

      const flat = flattenMetadata(metadata as Record<string, unknown>);
      const sortedKeys = Object.keys(flat).sort();

      // Group by prefix
      let currentPrefix = "";
      for (const key of sortedKeys) {
        const prefix = key.includes(":") ? key.split(":")[0].toUpperCase() : "";
        if (prefix && prefix !== currentPrefix) {
          lines.push("");
          lines.push(`[${prefix}]`);
          currentPrefix = prefix;
        }
        const value = flat[key];
        // Truncate very long values
        const displayValue =
          value.length > 200 ? value.slice(0, 200) + "..." : value;
        lines.push(`${key}: ${displayValue}`);
      }
    } catch (err) {
      lines.push(`Failed to fetch off-chain metadata: ${err instanceof Error ? err.message : String(err)}`);
    }
  } else {
    lines.push("No agent URI set — off-chain metadata not available.");
  }

  return {
    text: lines.join("\n"),
    structured: {
      agentId: agent.agentId,
      name,
      agentURI: agent.agentURI,
      onChain: reg,
      offChain: offChainMetadata,
    },
  };
}
