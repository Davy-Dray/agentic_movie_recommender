import { type DbConnection, schema, sql, type User } from "@movie-app/db";
import { ConflictException, Inject, Injectable } from "@nestjs/common";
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
    const nextRegion = dto.region !== undefined ? dto.region : user.region;

    if (nextDisplayName === user.displayName && nextRegion === user.region) {
      return this.toMeResponse(user);
    }

    const updated = await this.dbConn.db
      .update(schema.users)
      .set({
        displayName: nextDisplayName,
        region: nextRegion,
        updatedAt: new Date(),
      })
      .where(sql`${schema.users.id} = ${user.id} AND ${schema.users.deletedAt} IS NULL`)
      .returning();

    const row = updated[0] ?? user;
    this.auditLogger.log({
      event: "user.profile_updated",
      userId: user.id,
      ip: auditCtx.ip,
      userAgent: auditCtx.userAgent,
    });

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
    const effectiveDeletedAt = row?.deletedAt ?? deletedAt;
    const effectivePurgeAfter = row?.purgeAfter ?? purgeAfter;

    this.auditLogger.log({
      event: "user.soft_deleted",
      userId: user.id,
      ip: auditCtx.ip,
      userAgent: auditCtx.userAgent,
    });

    return {
      deletedAt: effectiveDeletedAt.toISOString(),
      purgeAfter: effectivePurgeAfter.toISOString(),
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
