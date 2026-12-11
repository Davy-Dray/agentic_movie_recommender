import { BullModule } from "@nestjs/bullmq";
import { Module } from "@nestjs/common";
import { AuditLoggerService } from "../common/audit/audit-logger.service";
import { SupabaseAdminService } from "../infrastructure/supabase/supabase-admin.service";
import { ACCOUNT_PURGE_QUEUE, AccountPurgeProcessor } from "./account-purge.processor";

@Module({
  imports: [BullModule.registerQueue({ name: ACCOUNT_PURGE_QUEUE })],
  providers: [AuditLoggerService, SupabaseAdminService, AccountPurgeProcessor],
})
export class AccountPurgeModule {}
