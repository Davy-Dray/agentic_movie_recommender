import { type DbConnection, schema, sql, type User } from "@movie-app/db";
import { ConflictException, ForbiddenException, Inject, Injectable } from "@nestjs/common";
import { AuditLoggerService } from "../common/audit/audit-logger.service";
import { DB_CONNECTION } from "../infrastructure/database/database.module";
import type { DeleteMeResponseDto, MeResponseDto, UpdateMeDto } from "./account.dto";

const SOFT_DELETE_GRACE_MS = 30 * 24 * 60 * 60 * 1000;

export interface RequestAuditContext {
  ip: string | null;
  userAgent: string | null;
}

@Injectable()
export class AccountService {
  constructor(
    @Inject(DB_CONNECTION) private readonly dbConn: DbConnection,
    private readonly auditLogger: AuditLoggerService,
  ) {}

  toMeResponse(user: User): MeResponseDto {
    return {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      region: user.region,
      onboardingCompletedAt: user.onboardingCompletedAt?.toISOString() ?? null,
      analyticsConsent: user.analyticsConsent,
      analyticsConsentUpdatedAt: user.analyticsConsentUpdatedAt?.toISOString() ?? null,
      deletedAt: user.deletedAt?.toISOString() ?? null,
      purgeAfter: user.purgeAfter?.toISOString() ?? null,
      createdAt: user.createdAt.toISOString(),
    };
  }

  async updateProfile(
    user: User,
    dto: UpdateMeDto,
    auditCtx: RequestAuditContext,
  ): Promise<MeResponseDto> {
    const nextDisplayName = dto.displayName !== undefined ? dto.displayName : user.displayName;
    const nextRegion = dto.region !== undefined && dto.region !== null ? dto.region : user.region;
    const profileChanged = nextDisplayName !== user.displayName || nextRegion !== user.region;
    const consentProvided = dto.analyticsConsent !== undefined;
    const nextAnalyticsConsent = consentProvided ? dto.analyticsConsent : user.analyticsConsent;

    if (!profileChanged && !consentProvided) {
      return this.toMeResponse(user);
    }

    const now = new Date();
    const updated = await this.dbConn.db
      .update(schema.users)
      .set({
        displayName: nextDisplayName,
        region: nextRegion,
        ...(consentProvided
          ? {
              analyticsConsent: nextAnalyticsConsent,
              analyticsConsentUpdatedAt: now,
            }
          : {}),
        updatedAt: now,
      })
      .where(sql`${schema.users.id} = ${user.id} AND ${schema.users.deletedAt} IS NULL`)
      .returning();

    const row = updated[0];
    if (!row) {
      throw new ForbiddenException({
        code: "ACCOUNT_SCHEDULED_FOR_DELETION",
        message: "Account is scheduled for deletion. Restore your account to continue.",
      });
    }

    if (profileChanged) {
      this.auditLogger.log({
        event: "user.profile_updated",
        userId: user.id,
        ip: auditCtx.ip,
        userAgent: auditCtx.userAgent,
      });
    }

    if (consentProvided) {
      this.auditLogger.log({
        event: "account.analytics_consent_updated",
        userId: user.id,
        ip: auditCtx.ip,
        userAgent: auditCtx.userAgent,
        metadata: { analyticsConsent: row.analyticsConsent },
      });
    }

    return this.toMeResponse(row);
  }

  async scheduleSoftDelete(
    user: User,
    auditCtx: RequestAuditContext,
  ): Promise<DeleteMeResponseDto> {
    // Idempotent: if already soft deleted, return existing schedule without extending purge_after.
    if (user.deletedAt && user.purgeAfter) {
      return {
        deletedAt: user.deletedAt.toISOString(),
        purgeAfter: user.purgeAfter.toISOString(),
      };
    }

    const deletedAt = new Date();
    const purgeAfter = new Date(deletedAt.getTime() + SOFT_DELETE_GRACE_MS);

    const updated = await this.dbConn.db
      .update(schema.users)
      .set({
        deletedAt,
        purgeAfter,
        updatedAt: deletedAt,
      })
      .where(sql`${schema.users.id} = ${user.id} AND ${schema.users.deletedAt} IS NULL`)
      .returning({
        deletedAt: schema.users.deletedAt,
        purgeAfter: schema.users.purgeAfter,
      });

    const row = updated[0];
    if (!row?.deletedAt || !row.purgeAfter) {
      // Concurrent DELETE already soft deleted this account; return persisted schedule without re-logging.
      const existing = await this.dbConn.db
        .select({
          deletedAt: schema.users.deletedAt,
          purgeAfter: schema.users.purgeAfter,
        })
        .from(schema.users)
        .where(sql`${schema.users.id} = ${user.id}`)
        .limit(1);
      const persisted = existing[0];
      return {
        deletedAt: (persisted?.deletedAt ?? deletedAt).toISOString(),
        purgeAfter: (persisted?.purgeAfter ?? purgeAfter).toISOString(),
      };
    }

    this.auditLogger.log({
      event: "user.soft_deleted",
      userId: user.id,
      ip: auditCtx.ip,
      userAgent: auditCtx.userAgent,
    });

    return {
      deletedAt: row.deletedAt.toISOString(),
      purgeAfter: row.purgeAfter.toISOString(),
    };
  }

  async restoreAccount(user: User, auditCtx: RequestAuditContext): Promise<MeResponseDto> {
    if (user.deletedAt === null) {
      throw new ConflictException({
        code: "ACCOUNT_ALREADY_ACTIVE",
        message: "Account is already active",
      });
    }

    // Atomic SQL guard prevents racing with the daily purge worker.
    const restored = await this.dbConn.db
      .update(schema.users)
      .set({
        deletedAt: null,
        purgeAfter: null,
        updatedAt: new Date(),
      })
      .where(
        sql`${schema.users.id} = ${user.id} AND ${schema.users.deletedAt} IS NOT NULL AND ${schema.users.purgeAfter} > now()`,
      )
      .returning();

    const row = restored[0];
    if (!row) {
      throw new ConflictException({
        code: "ACCOUNT_PURGE_EXPIRED",
        message: "The 30 day recovery window has expired",
      });
    }

    this.auditLogger.log({
      event: "user.restored",
      userId: user.id,
      ip: auditCtx.ip,
      userAgent: auditCtx.userAgent,
    });

    return this.toMeResponse(row);
  }
}
