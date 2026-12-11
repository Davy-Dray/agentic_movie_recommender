import createClient, { type ClientOptions, type Middleware } from "openapi-fetch";
import createQueryClient from "openapi-react-query";
import type { paths } from "./schema.js";

export type { components, operations, paths } from "./schema.js";

export type ApiClient = ReturnType<typeof createClient<paths>>;

export interface PublicClientOptions {
  baseUrl: string;
  fetch?: ClientOptions["fetch"];
}

export interface AuthedClientOptions extends PublicClientOptions {
  getAccessToken: () => Promise<string | null> | string | null;
}

/**
 * Public API client with no cookies or auth headers.
 * Safe for cached Server Components and public SEO pages.
 */
export function createPublicClient(options: PublicClientOptions): ApiClient {
  return createClient<paths>({
    baseUrl: options.baseUrl,
    fetch: options.fetch,
  });
}

/**
 * Authenticated API client injecting `Authorization: Bearer <token>` via middleware.
 * Works in browser, Next.js server routes, and future mobile clients.
 */
export function createAuthedClient(options: AuthedClientOptions): ApiClient {
  const client = createClient<paths>({
    baseUrl: options.baseUrl,
    fetch: options.fetch,
  });

  const authMiddleware: Middleware = {
    async onRequest({ request }) {
      const token = await options.getAccessToken();
      if (token) {
        request.headers.set("Authorization", `Bearer ${token}`);
      }
      return request;
    },
  };

  client.use(authMiddleware);
  return client;
}

/**
 * Wraps an `openapi-fetch` client with TanStack Query hooks.
 */
export function createApiQueryClient(client: ApiClient) {
  return createQueryClient(client);
}
