import { createPublicClient } from "@movie-app/api-client";

export function getApiBaseUrl(): string {
  return process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";
}

export function getPublicApiClient() {
  return createPublicClient({ baseUrl: getApiBaseUrl() });
}
