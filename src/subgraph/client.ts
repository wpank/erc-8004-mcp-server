import { GraphQLClient } from "graphql-request";

const SUBGRAPH_URL =
  "https://gateway.thegraph.com/api/00a452ad3cd1900273ea62c1bf283f93/subgraphs/id/6wQRC7geo9XYAhckfmfo8kbMRLeWU8KQd3XsJqFKmZLT";

export const client = new GraphQLClient(SUBGRAPH_URL);
