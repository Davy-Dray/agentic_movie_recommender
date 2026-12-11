import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Reflector } from "@nestjs/core";
import { createRemoteJWKSet, errors as joseErrors, jwtVerify } from "jose";
import { IS_OPTIONAL_AUTH_KEY } from "../common/decorators/optional-auth.decorator";
import { IS_PUBLIC_KEY } from "../common/decorators/public.decorator";
import type { AuthenticatedRequest } from "./auth.types";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BEARER_REGEX = /^bearer\s+(.+)$/i;

@Injectable()
export class SupabaseJwtGuard implements CanActivate {
  private jwks: ReturnType<typeof createRemoteJWKSet> | null = null;
  private issuer: string | null = null;

  constructor(
    private readonly reflector: Reflector,
    private readonly configService: ConfigService,
  ) {}

  private getJwks(): { jwks: ReturnType<typeof createRemoteJWKSet>; issuer: string } {
    if (this.jwks && this.issuer) {
      return { jwks: this.jwks, issuer: this.issuer };
    }
    const rawUrl = this.configService.get<string>("SUPABASE_URL");
    if (!rawUrl) {
      throw new ServiceUnavailableException({
        code: "AUTH_NOT_CONFIGURED",
        message: "Authentication service is not configured",
      });
    }
    const baseUrl = rawUrl.replace(/\/+$/, "");
    this.issuer = `${baseUrl}/auth/v1`;
    this.jwks = createRemoteJWKSet(new URL(`${baseUrl}/auth/v1/.well-known/jwks.json`));
    return { jwks: this.jwks, issuer: this.issuer };
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isOptionalAuth = this.reflector.getAllAndOverride<boolean>(IS_OPTIONAL_AUTH_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic && !isOptionalAuth) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const authHeader = request.headers.authorization;
    const match = authHeader ? BEARER_REGEX.exec(authHeader) : null;
    const token = match?.[1]?.trim();

    if (isOptionalAuth) {
      if (!token) {
        return true;
      }
      try {
        const { jwks, issuer } = this.getJwks();
        const { payload } = await jwtVerify(token, jwks, {
          algorithms: ["ES256"],
          issuer,
          audience: "authenticated",
        });
        const sub = typeof payload.sub === "string" ? payload.sub : "";
        const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
        if (UUID_REGEX.test(sub) && email) {
          request.jwtIdentity = { userId: sub, email };
        }
      } catch {
        // Public optional-auth route: ignore invalid tokens or transient JWKS faults
      }
      return true;
    }

    if (!token) {
      throw new UnauthorizedException({
        code: "MISSING_BEARER_TOKEN",
        message: "Missing or invalid authorization header",
      });
    }

    try {
      const { jwks, issuer } = this.getJwks();
      const { payload } = await jwtVerify(token, jwks, {
        algorithms: ["ES256"],
        issuer,
        audience: "authenticated",
      });

      const sub = typeof payload.sub === "string" ? payload.sub : "";
      const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";

      if (!UUID_REGEX.test(sub) || !email) {
        throw new UnauthorizedException({
          code: "INVALID_TOKEN_CLAIMS",
          message: "Token is missing required identity claims",
        });
      }

      request.jwtIdentity = { userId: sub, email };
      return true;
    } catch (error) {
      if (error instanceof UnauthorizedException || error instanceof ServiceUnavailableException) {
        throw error;
      }
      if (error instanceof joseErrors.JOSEError) {
        throw new UnauthorizedException({
          code: "INVALID_TOKEN",
          message: "Invalid or expired access token",
        });
      }
      throw new ServiceUnavailableException({
        code: "AUTH_VERIFICATION_UNAVAILABLE",
        message: "Authentication verification is temporarily unavailable",
      });
    }
  }
}
