import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import { handleSearchAgents } from "./tools/search-agents.js";
import { handleListAgents } from "./tools/list-agents.js";
import { handleGetAgent } from "./tools/get-agent.js";
import { handleGetAgentFeedback } from "./tools/get-agent-feedback.js";
import { handleGetAgentStats } from "./tools/get-agent-stats.js";
import { handleGetAgentMetadata } from "./tools/get-agent-metadata.js";

export function createServer(): McpServer {
  const server = new McpServer({
    name: "erc-8004-agents",
    version: "1.0.0",
  });

  // --- search_agents ---
  server.tool(
    "search_agents",
    "Search for ERC-8004 registered AI agents by name. Supports optional protocol filtering (MCP or A2A).",
    {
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
    },
    async (args) => {
      try {
        const text = await handleSearchAgents(args);
        return { content: [{ type: "text" as const, text }] };
      } catch (err) {
        return {
          content: [{ type: "text" as const, text: `Error searching agents: ${err instanceof Error ? err.message : String(err)}` }],
          isError: true,
        };
      }
    }
  );

  // --- list_agents ---
  server.tool(
    "list_agents",
    "Browse ERC-8004 registered AI agents with pagination and sorting. Supports protocol filtering.",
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
    },
    async (args) => {
      try {
        const text = await handleListAgents(args);
        return { content: [{ type: "text" as const, text }] };
      } catch (err) {
        return {
          content: [{ type: "text" as const, text: `Error listing agents: ${err instanceof Error ? err.message : String(err)}` }],
          isError: true,
        };
      }
    }
  );

  // --- get_agent ---
  server.tool(
    "get_agent",
    "Get full details for a specific ERC-8004 agent by ID, including contract state, services, metadata, statistics, and recent feedback.",
    {
      agentId: z.string().describe("The agent's subgraph entity ID (e.g., '11155111:1213')"),
    },
    async (args) => {
      try {
        const text = await handleGetAgent(args);
        return { content: [{ type: "text" as const, text }] };
      } catch (err) {
        return {
          content: [{ type: "text" as const, text: `Error fetching agent: ${err instanceof Error ? err.message : String(err)}` }],
          isError: true,
        };
      }
    }
  );

  // --- get_agent_feedback ---
  server.tool(
    "get_agent_feedback",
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
    async (args) => {
      try {
        const text = await handleGetAgentFeedback(args);
        return { content: [{ type: "text" as const, text }] };
      } catch (err) {
        return {
          content: [{ type: "text" as const, text: `Error fetching feedback: ${err instanceof Error ? err.message : String(err)}` }],
          isError: true,
        };
      }
    }
  );

  // --- get_agent_stats ---
  server.tool(
    "get_agent_stats",
    "Get engagement metrics, score breakdown, feedback tag analysis, and score distribution for an ERC-8004 agent.",
    {
      agentId: z.string().describe("The agent's subgraph entity ID (e.g., '11155111:1213')"),
    },
    async (args) => {
      try {
        const text = await handleGetAgentStats(args);
        return { content: [{ type: "text" as const, text }] };
      } catch (err) {
        return {
          content: [{ type: "text" as const, text: `Error fetching stats: ${err instanceof Error ? err.message : String(err)}` }],
          isError: true,
        };
      }
    }
  );

  // --- get_agent_metadata ---
  server.tool(
    "get_agent_metadata",
    "Get the full on-chain and off-chain metadata for an ERC-8004 agent. Fetches the IPFS registration file and returns all extended attributes (certifications, fitness stats, model info, social links, pricing, tags, version, etc.).",
    {
      agentId: z.string().describe("The agent's subgraph entity ID (e.g., '11155111:1213')"),
    },
    async (args) => {
      try {
        const text = await handleGetAgentMetadata(args);
        return { content: [{ type: "text" as const, text }] };
      } catch (err) {
        return {
          content: [{ type: "text" as const, text: `Error fetching metadata: ${err instanceof Error ? err.message : String(err)}` }],
          isError: true,
        };
      }
    }
  );

  return server;
}
