import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  getAgentWithFeedback,
  computeReputationSummary,
  computeValidationStatus,
} from "../subgraph/queries.js";
import { getDisplayName } from "../utils/format.js";

export function registerAgentProfileResources(server: McpServer) {
  // Agent profile resource
  server.resource(
    "agent-profile",
    new ResourceTemplate("erc8004://agent/{agentId}/profile", { list: undefined }),
    async (uri, { agentId }) => {
      const id = agentId as string;
      const agent = await getAgentWithFeedback(id, 5);

      if (!agent) {
        return {
          contents: [
            {
              uri: uri.href,
              mimeType: "application/json" as const,
              text: JSON.stringify({ error: "not_found", agentId: id }),
            },
          ],
        };
      }

      const profile = {
        agentId: agent.agentId,
        chainId: agent.chainId,
        name: getDisplayName(agent),
        owner: agent.owner,
        operators: agent.operators,
        agentURI: agent.agentURI,
        active: agent.registrationFile?.active ?? null,
        registrationFile: agent.registrationFile,
        stats: agent.stats,
        totalFeedback: agent.totalFeedback,
        createdAt: agent.createdAt,
        updatedAt: agent.updatedAt,
        lastActivity: agent.lastActivity,
      };

      return {
        contents: [
          {
            uri: uri.href,
            mimeType: "application/json" as const,
            text: JSON.stringify(profile, null, 2),
          },
        ],
      };
    },
  );

  // Agent reputation resource
  server.resource(
    "agent-reputation",
    new ResourceTemplate("erc8004://agent/{agentId}/reputation", { list: undefined }),
    async (uri, { agentId }) => {
      const id = agentId as string;
      const agent = await getAgentWithFeedback(id, 100);

      if (!agent) {
        return {
          contents: [
            {
              uri: uri.href,
              mimeType: "application/json" as const,
              text: JSON.stringify({ error: "not_found", agentId: id }),
            },
          ],
        };
      }

      const reputation = computeReputationSummary(agent);
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: "application/json" as const,
            text: JSON.stringify(
              {
                agentId: agent.agentId,
                name: getDisplayName(agent),
                reputation,
              },
              null,
              2,
            ),
          },
        ],
      };
    },
  );

  // Agent validation resource
  server.resource(
    "agent-validation",
    new ResourceTemplate("erc8004://agent/{agentId}/validation", { list: undefined }),
    async (uri, { agentId }) => {
      const id = agentId as string;
      const agent = await getAgentWithFeedback(id, 10);

      if (!agent) {
        return {
          contents: [
            {
              uri: uri.href,
              mimeType: "application/json" as const,
              text: JSON.stringify({ error: "not_found", agentId: id }),
            },
          ],
        };
      }

      const validation = computeValidationStatus(agent);
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: "application/json" as const,
            text: JSON.stringify(
              {
                agentId: agent.agentId,
                name: getDisplayName(agent),
                validation,
              },
              null,
              2,
            ),
          },
        ],
      };
    },
  );
}
