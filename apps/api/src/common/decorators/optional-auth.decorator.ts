import { SetMetadata } from "@nestjs/common";

export const IS_OPTIONAL_AUTH_KEY = "isOptionalAuth";

/**
 * Marks a `@Public()` route as accepting an optional `Authorization: Bearer` token.
 * When present and valid, `request.jwtIdentity` is populated; missing, invalid, or
 * unverifiable tokens are ignored so the public read still succeeds.
 */
export const OptionalAuth = () => SetMetadata(IS_OPTIONAL_AUTH_KEY, true);
