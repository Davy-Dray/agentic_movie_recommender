import { Film } from "lucide-react";
import type { ReactNode } from "react";

export interface AuthCardProps {
  title: string;
  description: string;
  children: ReactNode;
  footer?: ReactNode;
}

export function AuthCard({ title, description, children, footer }: AuthCardProps) {
  return (
    <div className="mx-auto flex w-full max-w-md flex-col justify-center py-8 sm:py-14">
      <div className="rounded-xl border border-border-subtle bg-surface p-6 shadow-xl sm:p-8">
        <div className="mb-6 space-y-2 text-center">
          <span
            aria-hidden="true"
            className="mx-auto inline-flex h-10 w-10 items-center justify-center rounded-lg bg-accent text-on-accent"
          >
            <Film className="h-5 w-5" />
          </span>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            {title}
          </h1>
          <p className="text-sm leading-relaxed text-ink-secondary">{description}</p>
        </div>
        {children}
        {footer ? (
          <div className="mt-6 border-t border-border-subtle pt-4 text-center text-sm text-ink-secondary">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}
