import { serializeJsonLd } from "@/lib/json-ld";

export interface JsonLdProps {
  data: Record<string, unknown>;
}

export function JsonLd({ data }: JsonLdProps) {
  const serialized = serializeJsonLd(data);
  return (
    <script
      type="application/ld+json"
      // biome-ignore lint/security/noDangerouslySetInnerHtml: serializeJsonLd escapes `<` as `\u003c` for safe Schema.org JSON LD output
      dangerouslySetInnerHTML={{ __html: serialized }}
    />
  );
}
