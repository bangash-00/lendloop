/* eslint-disable @typescript-eslint/no-explicit-any */
import type { ApiFromModules, FilterApi, FunctionReference } from "convex/server";
import type * as http from "../http.js";
import type * as loans from "../loans.js";
import type * as n8n from "../n8n.js";
import type * as seed from "../seed.js";
import type * as tools from "../tools.js";
import type * as users from "../users.js";

declare const fullApi: ApiFromModules<{
  http: typeof http;
  loans: typeof loans;
  n8n: typeof n8n;
  seed: typeof seed;
  tools: typeof tools;
  users: typeof users;
}>;

export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;
