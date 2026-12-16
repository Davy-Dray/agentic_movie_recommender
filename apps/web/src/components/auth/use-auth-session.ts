"use client";

import type { User as SupabaseUser } from "@supabase/supabase-js";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";
import { getAuthedApiClient } from "@/lib/api";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export const ME_QUERY_ROOT = ["me"] as const;

export function meQueryKey(userId: string | null | undefined) {
  return ["me", userId ?? "anonymous"] as const;
}

export interface MeProfile {
  id: string;
  email: string;
  displayName: string | null;
  region: string;
  onboardingCompletedAt: string | null;
  analyticsConsent: boolean;
  analyticsConsentUpdatedAt: string | null;
  deletedAt: string | null;
  purgeAfter: string | null;
  createdAt: string;
}

function hasSupabaseEnv(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

export function useSupabaseUser() {
  const [user, setUser] = useState<SupabaseUser | null>(null);
  const [loading, setLoading] = useState(true);
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!hasSupabaseEnv()) {
      setLoading(false);
      return;
    }

    const supabase = createSupabaseBrowserClient();
    let active = true;

    supabase.auth
      .getUser()
      .then(({ data }) => {
        if (active) {
          setUser(data.user ?? null);
          setLoading(false);
        }
      })
      .catch(() => {
        if (active) {
          setUser(null);
          setLoading(false);
        }
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) {
        return;
      }
      setUser(session?.user ?? null);
      if (event === "SIGNED_OUT") {
        queryClient.clear();
      } else if (event === "SIGNED_IN" || event === "USER_UPDATED") {
        void queryClient.invalidateQueries({ queryKey: ME_QUERY_ROOT });
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [queryClient]);

  const signOutLocal = useCallback(async () => {
    if (hasSupabaseEnv()) {
      const supabase = createSupabaseBrowserClient();
      await supabase.auth.signOut({ scope: "local" });
    }
    queryClient.clear();
  }, [queryClient]);

  return { user, loading, signOutLocal };
}

export function useMeQuery(userId: string | null | undefined, enabled: boolean) {
  return useQuery<MeProfile>({
    queryKey: meQueryKey(userId),
    enabled: enabled && Boolean(userId),
    queryFn: async () => {
      const client = getAuthedApiClient();
      const { data, error, response } = await client.GET("/v1/me");
      if (error || !data) {
        const err = new Error(
          typeof error === "object" && error !== null && "message" in error
            ? String((error as { message: unknown }).message)
            : "Failed to load profile",
        ) as Error & { statusCode?: number; code?: string };
        err.statusCode = response.status;
        if (typeof error === "object" && error !== null && "code" in error) {
          err.code = String((error as { code: unknown }).code);
        }
        throw err;
      }
      return data as MeProfile;
    },
  });
}
