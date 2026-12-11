import { type DbConnection, schema, sql } from "@movie-app/db";
import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type Redis from "ioredis";
import { AuditLoggerService } from "../common/audit/audit-logger.service";
import { ALLOW_SOFT_DELETED_KEY } from "../common/decorators/allow-soft-deleted.decorator";
import { IS_PUBLIC_KEY } from "../common/decorators/public.decorator";
import { DB_CONNECTION } from "../infrastructure/database/database.module";
import { REDIS_CACHE_CLIENT } from "../infrastructure/redis/redis.module";
import { type AuthenticatedRequest, PURGED_USER_KEY_PREFIX } from "./auth.types";

@Injectable()
export class ActiveUserGuard implements CanActivate {
  private readonly logger = new Logger(ActiveUserGuard.name);

  constructor(
    private readonly reflector: Reflector,
    @Inject(DB_CONNECTION) private readonly dbConn: DbConnection,
    @Inject(REDIS_CACHE_CLIENT) private readonly redisCache: Redis,
    private readonly auditLogger: AuditLoggerService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const identity = request.jwtIdentity;
    if (!identity) {
      throw new UnauthorizedException({
        code: "MISSING_IDENTITY",
        message: "Missing authenticated identity",
      });
    }

    // Reject mid-flight JWTs belonging to recently purged accounts (15m tombstone > 10m JWT TTL).
    let tombstoneCheckFailed = false;
    try {
      const tombstone = await this.redisCache.get(`${PURGED_USER_KEY_PREFIX}${identity.userId}`);
      if (tombstone) {
        throw new UnauthorizedException({
          code: "ACCOUNT_PURGED",
          message: "Account has been permanently deleted",
        });
      }
    } catch (error) {
      if (error instanceof UnauthorizedException) {
        throw error;
      }
      tombstoneCheckFailed = true;
      this.logger.warn(
        `Redis tombstone lookup unavailable: ${error instanceof Error ? error.message : String(error)}`,
      );
    }

    // SELECT first so normal authenticated requests pay a single indexed PK round trip.
    const existingRows = await this.dbConn.db
      .select()
      .from(schema.users)
      .where(sql`${schema.users.id} = ${identity.userId}`)
      .limit(1);

    let user = existingRows[0];

    if (!user) {
      // Never lazily insert a new user if Redis tombstone verification failed (prevents GDPR resurrection).
      if (tombstoneCheckFailed) {
        throw new ServiceUnavailableException({
          code: "AUTH_STORAGE_UNAVAILABLE",
          message: "Authentication state could not be verified. Please try again.",
        });
      }

      const inserted = await this.dbConn.db
        .insert(schema.users)
        .values({
          id: identity.userId,
          email: identity.email,
        })
        .onConflictDoNothing({ target: schema.users.id })
        .returning();

      if (inserted[0]) {
        user = inserted[0];
        this.auditLogger.log({
          event: "user.created",
          userId: identity.userId,
          ip: request.ip ?? null,
          userAgent: request.headers["user-agent"] ?? null,
        });
      } else {
        const retryRows = await this.dbConn.db
          .select()
          .from(schema.users)
          .where(sql`${schema.users.id} = ${identity.userId}`)
          .limit(1);
        user = retryRows[0];
      }
    }

    if (!user) {
      throw new UnauthorizedException({
        code: "USER_NOT_FOUND",
        message: "User record could not be loaded",
      });
    }

    // Keep email synced from Supabase Auth only while account is active.
    if (user.deletedAt === null && user.email !== identity.email) {
      const updated = await this.dbConn.db
        .update(schema.users)
        .set({ email: identity.email, updatedAt: new Date() })
        .where(sql`${schema.users.id} = ${identity.userId} AND ${schema.users.deletedAt} IS NULL`)
        .returning();
      if (updated[0]) {
        user = updated[0];
      }
    }

    request.user = user;

    if (user.deletedAt !== null) {
      const allowSoftDeleted = this.reflector.getAllAndOverride<boolean>(ALLOW_SOFT_DELETED_KEY, [
        context.getHandler(),
        context.getClass(),
      ]);
      if (!allowSoftDeleted) {
        throw new ForbiddenException({
          code: "ACCOUNT_SCHEDULED_FOR_DELETION",
          message: "Account is scheduled for deletion. Restore your account to continue.",
        });
      }
    }

    return true;
  }
}
