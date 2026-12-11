function hasControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
}

/**
 * Validates the `next` query parameter on auth callback routes to prevent open redirects.
 * Allows only relative paths starting with a single `/` and rejects backslashes and control chars.
 */
export function getSafeRedirectPath(nextParam: string | null): string {
  if (!nextParam) {
    return "/";
  }

  if (
    !nextParam.startsWith("/") ||
    nextParam.startsWith("//") ||
    nextParam.includes("\\") ||
    hasControlChar(nextParam)
  ) {
    return "/";
  }

  return nextParam;
}
