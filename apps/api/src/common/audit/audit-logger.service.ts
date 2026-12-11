import { Injectable } from "@nestjs/common";
import { PinoLogger } from "nestjs-pino";

export type SecurityAuditEvent =
  | "user.created"
  | "user.profile_updated"
  | "user.soft_deleted"
  | "user.restored"
  | "user.purged";

export interface SecurityAuditPayload {
  event: SecurityAuditEvent;
  userId: string;
  ip: string | null;
  userAgent: string | null;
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
      },
      `security_audit:${payload.event}`,
    );
  }
}
