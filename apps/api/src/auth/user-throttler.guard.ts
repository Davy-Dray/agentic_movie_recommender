import { Injectable, Logger } from "@nestjs/common";
import { ThrottlerException, ThrottlerGuard, type ThrottlerRequest } from "@nestjs/throttler";
import { IS_PUBLIC_KEY } from "../common/decorators/public.decorator";
import type { AuthenticatedRequest } from "./auth.types";

@Injectable()
export class UserThrottlerGuard extends ThrottlerGuard {
  private readonly guardLogger = new Logger(UserThrottlerGuard.name);

  protected override async getTracker(req: Record<string, unknown>): Promise<string> {
    const authReq = req as unknown as AuthenticatedRequest & { __isPublicRoute?: boolean };
    if (authReq.__isPublicRoute) {
      return authReq.ip ?? "unknown";
    }
    return authReq.jwtIdentity?.userId ?? authReq.ip ?? "unknown";
  }

  protected override async handleRequest(requestProps: ThrottlerRequest): Promise<boolean> {
    const { context } = requestProps;
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      const req = context.switchToHttp().getRequest<Record<string, unknown>>();
      req.__isPublicRoute = true;
    }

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
