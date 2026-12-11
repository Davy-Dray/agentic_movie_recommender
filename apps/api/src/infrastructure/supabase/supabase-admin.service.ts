import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

@Injectable()
export class SupabaseAdminService {
  private readonly logger = new Logger(SupabaseAdminService.name);
  private client: SupabaseClient | null = null;

  constructor(private readonly configService: ConfigService) {}

  private getClient(): SupabaseClient {
    if (this.client) {
      return this.client;
    }
    const url = this.configService.get<string>("SUPABASE_URL");
    const serviceRoleKey = this.configService.get<string>("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !serviceRoleKey) {
      throw new Error(
        "SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be configured for admin ops",
      );
    }
    this.client = createClient(url, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
    return this.client;
  }

  /**
   * Permanently deletes a user from Supabase `auth.users`.
   * Treats `user_not_found` / 404 as idempotent success; throws on transient errors so BullMQ retries.
   */
  async deleteAuthUser(userId: string): Promise<void> {
    const client = this.getClient();
    const { error } = await client.auth.admin.deleteUser(userId);
    if (!error) {
      return;
    }

    const code = "code" in error ? String(error.code) : "";
    const status = "status" in error ? Number(error.status) : 0;
    if (code === "user_not_found" || status === 404) {
      this.logger.log(`Supabase auth user ${userId} already deleted, treating as idempotent`);
      return;
    }

    throw new Error(`Failed to delete Supabase auth user ${userId}: ${error.message}`);
  }
}
