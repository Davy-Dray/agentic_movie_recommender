import { Injectable, Logger } from "@nestjs/common";
import { ThrottlerGuard, type ThrottlerRequest } from "@nestjs/throttler";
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
      // ThrottlerException has status 429; rethrow real rate-limit rejections.
      if (
        typeof error === "object" &&
        error !== null &&
        "getStatus" in error &&
        typeof (error as { getStatus: () => number }).getStatus === "function" &&
        (error as { getStatus: () => number }).getStatus() === 429
      ) {
        throw error;
      }
      this.guardLogger.warn(
        `Rate limiter storage unavailable, failing open: ${error instanceof Error ? error.message : String(error)}`,
      );
      return true;
    }
  }
}
