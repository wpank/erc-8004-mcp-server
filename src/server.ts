import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod/v3";

import { handleSearchAgents } from "./tools/search-agents.js";
import { handleListAgents } from "./tools/list-agents.js";
import { handleGetAgent } from "./tools/get-agent.js";
import { handleGetAgentFeedback } from "./tools/get-agent-feedback.js";
import { handleGetAgentStats } from "./tools/get-agent-stats.js";
import { handleGetAgentMetadata } from "./tools/get-agent-metadata.js";
import { handleGetReputation } from "./tools/get-reputation.js";
import { handleGetFeedbackDetails } from "./tools/get-feedback-details.js";
import { handleGetValidation } from "./tools/get-validation.js";
import { handleResolveServices } from "./tools/resolve-services.js";
import { handleEvaluateTrust } from "./tools/evaluate-trust.js";

import { registerAgentProfileResources } from "./resources/agent-profile.js";
import { registerRegistryStatsResources } from "./resources/registry-stats.js";
import { registerReferenceDataResources } from "./resources/reference-data.js";

import { registerEvaluateTrustPrompt } from "./prompts/evaluate-trust.js";
import { registerCompareAgentsPrompt } from "./prompts/compare-agents.js";
import { registerFindAgentPrompt } from "./prompts/find-agent.js";
import { registerAuditFeedbackPrompt } from "./prompts/audit-feedback.js";

import type { ToolResult } from "./types/agent.js";

const READ_ONLY = { readOnlyHint: true };

function toolResponse(result: ToolResult) {
  return {
    content: [{ type: "text" as const, text: result.text }],
    structuredContent: result.structured,
  };
}

function errorResponse(prefix: string, err: unknown) {
  return {
    content: [{ type: "text" as const, text: `${prefix}: ${err instanceof Error ? err.message : String(err)}` }],
    isError: true as const,
  };
}

export function createServer(): McpServer {
  const server = new McpServer({
    name: "erc-8004-agents",
    version: "1.0.0",
  });

  // --- erc8004_search_agents ---
  server.tool(
    "erc8004_search_agents",
    "Search for ERC-8004 registered AI agents by name. Supports optional protocol and chain filtering.",
    {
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
    },
    READ_ONLY,
    async (args) => {
      try {
        return toolResponse(await handleSearchAgents(args));
      } catch (err) {
        return errorResponse("Error searching agents", err);
      }
    },
  );

  // --- erc8004_list_agents ---
  server.tool(
    "erc8004_list_agents",
    "Browse ERC-8004 registered AI agents with pagination and sorting. Supports protocol and chain filtering.",
    {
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
    },
    READ_ONLY,
    async (args) => {
      try {
        return toolResponse(await handleListAgents(args));
      } catch (err) {
        return errorResponse("Error listing agents", err);
      }
    },
  );

  // --- erc8004_get_agent ---
  server.tool(
    "erc8004_get_agent",
    "Get full details for a specific ERC-8004 agent by ID, including contract state, services, metadata, statistics, and recent feedback.",
    {
      agentId: z.string().describe("The agent's subgraph entity ID (e.g., '11155111:1213')"),
    },
    READ_ONLY,
    async (args) => {
      try {
        return toolResponse(await handleGetAgent(args));
      } catch (err) {
        return errorResponse("Error fetching agent", err);
      }
    },
  );

  // --- erc8004_get_agent_feedback ---
  server.tool(
    "erc8004_get_agent_feedback",
    "Get all feedback and reviews for an ERC-8004 agent, including scores, tags, review text, and MCP/A2A context.",
    {
      agentId: z.string().describe("The agent's subgraph entity ID (e.g., '11155111:1213')"),
      limit: z
        .number()
        .int()
        .min(1)
        .max(100)
        .default(50)
        .describe("Maximum number of feedback entries to return (default: 50)"),
    },
    READ_ONLY,
    async (args) => {
      try {
        return toolResponse(await handleGetAgentFeedback(args));
      } catch (err) {
        return errorResponse("Error fetching feedback", err);
      }
    },
  );

  // --- erc8004_get_agent_stats ---
  server.tool(
    "erc8004_get_agent_stats",
    "Get engagement metrics, score breakdown, feedback tag analysis, and score distribution for an ERC-8004 agent.",
    {
      agentId: z.string().describe("The agent's subgraph entity ID (e.g., '11155111:1213')"),
    },
    READ_ONLY,
    async (args) => {
      try {
        return toolResponse(await handleGetAgentStats(args));
      } catch (err) {
        return errorResponse("Error fetching stats", err);
      }
    },
  );

  // --- erc8004_get_agent_metadata ---
  server.tool(
    "erc8004_get_agent_metadata",
    "Get the full on-chain and off-chain metadata for an ERC-8004 agent. Fetches the IPFS registration file and returns all extended attributes.",
    {
      agentId: z.string().describe("The agent's subgraph entity ID (e.g., '11155111:1213')"),
    },
    READ_ONLY,
    async (args) => {
      try {
        return toolResponse(await handleGetAgentMetadata(args));
      } catch (err) {
        return errorResponse("Error fetching metadata", err);
      }
    },
  );

  // --- erc8004_get_reputation_summary ---
  server.tool(
    "erc8004_get_reputation_summary",
    "Get the aggregated reputation summary for an ERC-8004 agent from the Reputation Registry.",
    {
      agentId: z.string().describe("The agent's subgraph entity ID (e.g., '11155111:1213')"),
    },
    READ_ONLY,
    async (args) => {
      try {
        return toolResponse(await handleGetReputation(args));
      } catch (err) {
        return errorResponse("Error fetching reputation", err);
      }
    },
  );

  // --- erc8004_get_feedback_details ---
  server.tool(
    "erc8004_get_feedback_details",
    "Get detailed individual feedback records from the Reputation Registry, including signed values and revocation status.",
    {
      agentId: z.string().describe("The agent's subgraph entity ID (e.g., '11155111:1213')"),
      limit: z
        .number()
        .int()
        .min(1)
        .max(100)
        .default(50)
        .describe("Maximum number of feedback records (default: 50)"),
      includeRevoked: z
        .boolean()
        .default(false)
        .describe("Include revoked feedback entries (default: false)"),
    },
    READ_ONLY,
    async (args) => {
      try {
        return toolResponse(await handleGetFeedbackDetails(args));
      } catch (err) {
        return errorResponse("Error fetching feedback details", err);
      }
    },
  );

  // --- erc8004_get_validation_status ---
  server.tool(
    "erc8004_get_validation_status",
    "Check the validation status of an ERC-8004 agent from the Validation Registry (zkML, TEE attestation, or stake-secured re-execution).",
    {
      agentId: z.string().describe("The agent's subgraph entity ID (e.g., '11155111:1213')"),
    },
    READ_ONLY,
    async (args) => {
      try {
        return toolResponse(await handleGetValidation(args));
      } catch (err) {
        return errorResponse("Error fetching validation status", err);
      }
    },
  );

  // --- erc8004_resolve_agent_services ---
  server.tool(
    "erc8004_resolve_agent_services",
    "Parse the agent's registration file and return typed service endpoints (MCP, A2A, ENS, DID).",
    {
      agentId: z.string().describe("The agent's subgraph entity ID (e.g., '11155111:1213')"),
    },
    READ_ONLY,
    async (args) => {
      try {
        return toolResponse(await handleResolveServices(args));
      } catch (err) {
        return errorResponse("Error resolving services", err);
      }
    },
  );

  // --- erc8004_evaluate_agent_trust ---
  server.tool(
    "erc8004_evaluate_agent_trust",
    "Composite tool that combines identity, reputation, and validation data to produce a holistic trust evaluation for an agent.",
    {
      agentId: z.string().describe("The agent's subgraph entity ID (e.g., '11155111:1213')"),
    },
    READ_ONLY,
    async (args) => {
      try {
        return toolResponse(await handleEvaluateTrust(args));
      } catch (err) {
        return errorResponse("Error evaluating trust", err);
      }
    },
  );

  // --- Register Resources ---
  registerAgentProfileResources(server);
  registerRegistryStatsResources(server);
  registerReferenceDataResources(server);

  // --- Register Prompts ---
  registerEvaluateTrustPrompt(server);
  registerCompareAgentsPrompt(server);
  registerFindAgentPrompt(server);
  registerAuditFeedbackPrompt(server);

  return server;
}
