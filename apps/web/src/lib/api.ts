import { createAuthedClient, createPublicClient } from "@movie-app/api-client";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export function getApiBaseUrl(): string {
  return process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";
}

export function getPublicApiClient() {
  return createPublicClient({ baseUrl: getApiBaseUrl() });
}

export function getAuthedApiClient() {
  return createAuthedClient({
    baseUrl: getApiBaseUrl(),
    getAccessToken: async () => {
      const supabase = createSupabaseBrowserClient();
      const {
        data: { session },
      } = await supabase.auth.getSession();
      return session?.access_token ?? null;
    },
  });
}
