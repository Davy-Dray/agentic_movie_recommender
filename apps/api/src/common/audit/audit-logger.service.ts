import { Injectable } from "@nestjs/common";
import { PinoLogger } from "nestjs-pino";

export type SecurityAuditEvent =
  | "user.created"
  | "user.profile_updated"
  | "account.analytics_consent_updated"
  | "user.soft_deleted"
  | "user.restored"
  | "user.purged";

export interface SecurityAuditPayload {
  event: SecurityAuditEvent;
  userId: string;
  ip: string | null;
  userAgent: string | null;
  metadata?: Record<string, boolean | string | number | null>;
}

@Injectable()
export class AuditLoggerService {
  constructor(private readonly logger: PinoLogger) {
    this.logger.setContext(AuditLoggerService.name);
  }

  log(payload: SecurityAuditPayload): void {
    this.logger.info(
      {
        audit: true,
        event: payload.event,
        userId: payload.userId,
        ip: payload.ip,
        userAgent: payload.userAgent,
        ...(payload.metadata ? { metadata: payload.metadata } : {}),
      },
      `security_audit:${payload.event}`,
    );
  }
}
