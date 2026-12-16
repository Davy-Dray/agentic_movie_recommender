export interface LegalConfig {
  operatorName: string;
  contactEmail: string;
  jurisdiction: string;
  effectiveDate: string;
}

export const TMDB_ATTRIBUTION_TEXT =
  "This product uses the TMDB API but is not endorsed or certified by TMDB.";

export const JUSTWATCH_ATTRIBUTION_TEXT =
  "Regional streaming availability data is provided by JustWatch via TMDB.";

export const OPEN_COOKIE_PREFERENCES_EVENT = "reel:open-cookie-preferences";

export function getLegalConfig(): LegalConfig {
  return {
    operatorName: process.env.NEXT_PUBLIC_LEGAL_OPERATOR_NAME?.trim() || "Reel",
    contactEmail: process.env.NEXT_PUBLIC_LEGAL_CONTACT_EMAIL?.trim() || "privacy@reel.app",
    jurisdiction: process.env.NEXT_PUBLIC_LEGAL_JURISDICTION?.trim() || "European Union",
    effectiveDate: process.env.NEXT_PUBLIC_LEGAL_EFFECTIVE_DATE?.trim() || "2026-12-15",
  };
}
