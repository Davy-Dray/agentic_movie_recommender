/**
 * Validates the `next` query parameter on auth callback routes to prevent open redirects.
 * Allows only relative paths starting with a single `/`.
 */
export function getSafeRedirectPath(nextParam: string | null): string {
  if (!nextParam) {
    return "/";
  }

  if (!nextParam.startsWith("/") || nextParam.startsWith("//")) {
    return "/";
  }

  return nextParam;
}
