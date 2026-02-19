// Agent registration file from IPFS (indexed by subgraph)
export interface AgentRegistrationFile {
  name: string | null;
  description: string | null;
  image: string | null;
  active: boolean | null;
  x402Support: boolean | null;
  supportedTrusts: string[];
  mcpEndpoint: string | null;
  mcpVersion: string | null;
  mcpTools: string[];
  mcpPrompts: string[];
  mcpResources: string[];
  a2aEndpoint: string | null;
  a2aVersion: string | null;
  a2aSkills: string[];
  ens: string | null;
  did: string | null;
}

// Core agent entity from subgraph
export interface Agent {
  id: string;
  agentId: string;
  chainId: string;
  owner: string;
  operators: string[];
  agentURI: string | null;
  createdAt: string;
  updatedAt: string;
  totalFeedback: string;
  lastActivity: string;
  registrationFile: AgentRegistrationFile | null;
}

// Feedback file content (attached to feedback entries)
export interface FeedbackFile {
  text: string | null;
  mcpTool: string | null;
  mcpPrompt: string | null;
  mcpResource: string | null;
  a2aSkills: string[];
  a2aContextId: string | null;
  a2aTaskId: string | null;
}

// User feedback entry
export interface Feedback {
  id: string;
  value: string;
  tag1: string | null;
  tag2: string | null;
  clientAddress: string;
  createdAt: string;
  revoked: boolean;
  feedbackFile: FeedbackFile | null;
}

// Agent statistics from subgraph
export interface AgentStats {
  totalFeedback: string;
  averageFeedbackValue: string;
  averageValidationScore: string;
  totalValidations: string;
  completedValidations: string;
  lastActivity: string;
}

// Aggregated reputation data from the Reputation Registry
export interface ReputationSummary {
  agentId: string;
  totalFeedback: string;
  averageScore: string;
  tagBreakdown: Record<string, number>;
  recentTrend: "improving" | "declining" | "stable";
  topProviders: Array<{
    address: string;
    feedbackCount: number;
    averageScore: string;
  }>;
}

// Validation data from the Validation Registry
export interface ValidationStatus {
  agentId: string;
  validated: boolean;
  method: "zkml" | "tee-attestation" | "stake-secured" | null;
  lastValidated: string | null;
  validationScore: string | null;
  history: Array<{
    timestamp: string;
    score: string;
    method: string;
  }>;
}

// Agent with all related data (for detail view)
export interface AgentWithDetails extends Agent {
  feedback: Feedback[];
  stats: AgentStats | null;
  reputation: ReputationSummary | null;
  validation: ValidationStatus | null;
}

// Extended off-chain metadata (raw IPFS JSON, includes all custom attributes)
export interface OffChainMetadata {
  name?: string;
  type?: string;
  image?: string;
  description?: string;
  active?: boolean;
  services?: Array<{
    name: string;
    version: string;
    endpoint: string;
    skills?: number;
    domains?: number;
  }>;
  registrations?: Array<{
    registry: string;
    chainId: string;
    agentId: string;
  }>;
  // All additional key-value attributes (CERT:*, FITNESS:*, MODEL:*, SOCIAL:*, PRICING:*, etc.)
  [key: string]: unknown;
}

// Per-chain configuration for multi-chain support
export interface ChainConfig {
  chainId: string;
  name: string;
  enabled: boolean;
  subgraphUrl: string;
  contracts: {
    identity: string;
    reputation: string;
    validation: string;
  };
}

// Tool handler return type
export interface ToolResult {
  text: string;
  structured: Record<string, unknown>;
}
