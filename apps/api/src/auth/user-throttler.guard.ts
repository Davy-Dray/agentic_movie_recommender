import { Injectable, Logger } from "@nestjs/common";
import { ThrottlerException, ThrottlerGuard, type ThrottlerRequest } from "@nestjs/throttler";
import type { AuthenticatedRequest } from "./auth.types";

@Injectable()
export class UserThrottlerGuard extends ThrottlerGuard {
  private readonly guardLogger = new Logger(UserThrottlerGuard.name);

  protected override async getTracker(req: Record<string, unknown>): Promise<string> {
    const authReq = req as unknown as AuthenticatedRequest;
    return authReq.jwtIdentity?.userId ?? authReq.ip ?? "unknown";
  }

  protected override async handleRequest(requestProps: ThrottlerRequest): Promise<boolean> {
    try {
      return await super.handleRequest(requestProps);
    } catch (error) {
      if (error instanceof ThrottlerException) {
        throw error;
      }
      this.guardLogger.warn(
        `Rate limiter storage unavailable, failing open: ${error instanceof Error ? error.message : String(error)}`,
      );
      return true;
    }
  }
}
