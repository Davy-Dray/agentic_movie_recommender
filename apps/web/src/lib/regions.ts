export const SUPPORTED_REGIONS = [
  { code: "US", label: "United States (US)" },
  { code: "DE", label: "Germany (DE)" },
  { code: "GB", label: "United Kingdom (GB)" },
  { code: "CA", label: "Canada (CA)" },
  { code: "FR", label: "France (FR)" },
  { code: "NL", label: "Netherlands (NL)" },
  { code: "ES", label: "Spain (ES)" },
  { code: "IT", label: "Italy (IT)" },
  { code: "AU", label: "Australia (AU)" },
  { code: "JP", label: "Japan (JP)" },
  { code: "KR", label: "South Korea (KR)" },
  { code: "BR", label: "Brazil (BR)" },
  { code: "IN", label: "India (IN)" },
  { code: "SE", label: "Sweden (SE)" },
  { code: "CH", label: "Switzerland (CH)" },
  { code: "AT", label: "Austria (AT)" },
] as const;

export function isSupportedRegion(code: string): boolean {
  return SUPPORTED_REGIONS.some((entry) => entry.code === code);
}

export function getRegionLabel(code: string): string {
  return SUPPORTED_REGIONS.find((entry) => entry.code === code)?.label ?? code;
}
