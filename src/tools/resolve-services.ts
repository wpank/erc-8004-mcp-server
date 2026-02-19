import { z } from "zod/v3";
import { getAgentWithFeedback } from "../subgraph/queries.js";
import { getDisplayName } from "../utils/format.js";
import { fetchOffChainMetadata } from "../utils/ipfs.js";
import type { ToolResult } from "../types/agent.js";

export const resolveServicesSchema = z.object({
  agentId: z.string().describe("The agent's subgraph entity ID (e.g., '11155111:1213')"),
});

export type ResolveServicesInput = z.infer<typeof resolveServicesSchema>;

export async function handleResolveServices(input: ResolveServicesInput): Promise<ToolResult> {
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
  const services: Array<Record<string, unknown>> = [];

  lines.push(`# Services for ${name} (ID: ${agent.agentId})`);
  lines.push("");

  // On-chain registered services
  lines.push("## On-Chain Service Endpoints");

  if (reg?.mcpEndpoint) {
    lines.push(`### MCP Service`);
    lines.push(`Endpoint: ${reg.mcpEndpoint}`);
    if (reg.mcpVersion) lines.push(`Version: ${reg.mcpVersion}`);
    if (reg.mcpTools.length > 0) lines.push(`Tools: ${reg.mcpTools.join(", ")}`);
    if (reg.mcpPrompts.length > 0) lines.push(`Prompts: ${reg.mcpPrompts.join(", ")}`);
    if (reg.mcpResources.length > 0) lines.push(`Resources: ${reg.mcpResources.join(", ")}`);
    lines.push("");

    services.push({
      protocol: "mcp",
      endpoint: reg.mcpEndpoint,
      version: reg.mcpVersion,
      tools: reg.mcpTools,
      prompts: reg.mcpPrompts,
      resources: reg.mcpResources,
    });
  }

  if (reg?.a2aEndpoint) {
    lines.push(`### A2A Service`);
    lines.push(`Endpoint: ${reg.a2aEndpoint}`);
    if (reg.a2aVersion) lines.push(`Version: ${reg.a2aVersion}`);
    if (reg.a2aSkills.length > 0) lines.push(`Skills: ${reg.a2aSkills.join(", ")}`);
    lines.push("");

    services.push({
      protocol: "a2a",
      endpoint: reg.a2aEndpoint,
      version: reg.a2aVersion,
      skills: reg.a2aSkills,
    });
  }

  // Identity
  if (reg?.ens) {
    lines.push(`### ENS`);
    lines.push(`Name: ${reg.ens}`);
    lines.push("");
    services.push({ protocol: "ens", name: reg.ens });
  }

  if (reg?.did) {
    lines.push(`### DID`);
    lines.push(`Identifier: ${reg.did}`);
    lines.push("");
    services.push({ protocol: "did", identifier: reg.did });
  }

  if (!reg?.mcpEndpoint && !reg?.a2aEndpoint && !reg?.ens && !reg?.did) {
    lines.push("No standard service endpoints registered on-chain.");
    lines.push("");
  }

  // Off-chain services from IPFS
  if (agent.agentURI) {
    lines.push("## Off-Chain Services (IPFS)");
    try {
      const metadata = await fetchOffChainMetadata(agent.agentURI);
      if (metadata.services && metadata.services.length > 0) {
        for (const svc of metadata.services) {
          lines.push(`### ${svc.name}`);
          lines.push(`Endpoint: ${svc.endpoint}`);
          lines.push(`Version: ${svc.version}`);
          if (svc.skills) lines.push(`Skills: ${svc.skills}`);
          if (svc.domains) lines.push(`Domains: ${svc.domains}`);
          lines.push("");

          services.push({
            protocol: "custom",
            source: "ipfs",
            name: svc.name,
            endpoint: svc.endpoint,
            version: svc.version,
            skills: svc.skills,
            domains: svc.domains,
          });
        }
      } else {
        lines.push("No additional services found in IPFS metadata.");
        lines.push("");
      }
    } catch (err) {
      lines.push(`Failed to fetch IPFS metadata: ${err instanceof Error ? err.message : String(err)}`);
      lines.push("");
    }
  }

  return {
    text: lines.join("\n"),
    structured: {
      agentId: agent.agentId,
      name,
      services,
    },
  };
}
