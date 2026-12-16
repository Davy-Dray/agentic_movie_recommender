import Link from "next/link";
import type { ReactNode } from "react";
import { getLegalConfig } from "@/lib/legal";

export interface LegalPageShellProps {
  title: string;
  subtitle: string;
  currentPath: "/privacy" | "/terms" | "/cookies";
  children: ReactNode;
}

const LEGAL_LINKS = [
  { href: "/privacy", label: "Privacy Policy" },
  { href: "/terms", label: "Terms of Use" },
  { href: "/cookies", label: "Cookie Notice" },
] as const;

export function LegalPageShell({ title, subtitle, currentPath, children }: LegalPageShellProps) {
  const legal = getLegalConfig();

  return (
    <article className="mx-auto max-w-3xl space-y-8 py-4 sm:py-6">
      <header className="space-y-4 border-b border-border-subtle pb-6">
        <nav aria-label="Legal pages" className="flex flex-wrap items-center gap-2 text-xs">
          {LEGAL_LINKS.map((item) => {
            const active = item.href === currentPath;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={
                  active
                    ? "rounded-full bg-elevated px-3 py-1.5 font-medium text-accent"
                    : "rounded-full border border-border-subtle px-3 py-1.5 text-ink-secondary transition-colors hover:bg-elevated hover:text-ink"
                }
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="space-y-2">
          <h1 className="font-display text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
            {title}
          </h1>
          <p className="text-base text-ink-secondary">{subtitle}</p>
        </div>

        <dl className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-ink-muted">
          <div className="flex gap-1.5">
            <dt className="font-medium text-ink-secondary">Operator:</dt>
            <dd>{legal.operatorName}</dd>
          </div>
          <div className="flex gap-1.5">
            <dt className="font-medium text-ink-secondary">Effective date:</dt>
            <dd>{legal.effectiveDate}</dd>
          </div>
          <div className="flex gap-1.5">
            <dt className="font-medium text-ink-secondary">Jurisdiction:</dt>
            <dd>{legal.jurisdiction}</dd>
          </div>
        </dl>
      </header>

      <div className="space-y-8 text-sm leading-relaxed text-ink-secondary sm:text-base">
        {children}
      </div>
    </article>
  );
}
