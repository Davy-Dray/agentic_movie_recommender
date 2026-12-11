# 0003. Establish Warm Cinema Editorial design system and UI foundation

**Date**: 2026-12-11
**Status**: In Progress

## Summary

This spec defines the visual language, color and typography tokens, responsive app shell, accessible base components, and `MovieCard` pattern for `apps/web`, documented in a root `design.md` file. It adopts a Warm Cinema Editorial aesthetic (warm obsidian dark surfaces by default with an optional warm paper light mode, Fraunces serif display headlines paired with Inter UI text, and amber gold accents verified for WCAG AA contrast). Building these primitives and a local development preview route (`/design-system`) now gives Slices 1 through 7 cohesive, keyboard accessible components without per screen styling drift.

## Requirements

**User stories**:
- As a movie fan on mobile or desktop, I want a warm, cinema focused interface where movie posters and recommendation reasons are easy to scan in dark mode (with an optional light mode toggle).
- As a mobile user, I want thumb friendly bottom tab navigation (`Feed`, `Vibe`, `Watchlist`, `Account`) and quick card actions that work without hover states.
- As a keyboard or screen reader user, I want visible focus rings, skip links, semantic landmarks, and clear ARIA labels on every button, dialog, and movie card action.
- As a developer, I want `design.md`, Tailwind CSS v4 tokens, shadcn/ui primitives, and a dev only `/design-system` showcase so every future slice reuses the same tested building blocks.

**Acceptance criteria**:
- **AC-1**: Root `design.md` documents the Warm Cinema Editorial art direction, dark and light semantic color tokens (with exact hex values and scrim tokens), Fraunces plus Inter typography scale (sizes, line heights, weights, letter spacing), spacing and radius scale, responsive breakpoints (`sm`, `md`, `lg`, `xl`), `AppShell` navigation rules, `MovieCard` anatomy, and WCAG AA accessibility rules.
- **AC-2**: `apps/web/src/app/globals.css` defines `@custom-variant dark (&:where(.dark, .dark *));`, dark (default `:root`) and light (`.light`) CSS custom properties (with `color-scheme: dark` / `light`), shadcn standard variable aliases, and Tailwind CSS v4 `@theme inline` tokens; `apps/web/src/app/layout.tsx` attaches `--font-fraunces` and `--font-inter` via `next/font/google` on `<html>`, wraps the app in `next-themes` (`attribute="class"`, `defaultTheme="dark"`, `enableSystem={false}`, `suppressHydrationWarning`), mounts a theme synced `sonner` `<Toaster />` in `Providers`, and renders a hydration safe `ThemeToggle`.
- **AC-3**: Accessible shadcn/ui Radix primitives (`Button`, `Input`, `Dialog`, `Sheet`, `Tabs`, `Badge`, `Skeleton`, `Toaster`) plus `tw-animate-css` and `cn()` utility (`clsx` + `tailwind-merge` + `class-variance-authority` + `lucide-react`) are installed in `apps/web/src/components/ui/` using named exports only, with `min-h-11` (44px) mobile touch targets on interactive controls.
- **AC-4**: Responsive `AppShell` is mounted in `apps/web/src/app/layout.tsx` (with nested `<main>` removed from `page.tsx`), rendering a skip to content link targeting `<main id="main-content" tabIndex={-1}>`, a desktop top navigation bar (`md+`) with brand mark, primary links (`Feed`, `Vibe`, `Watchlist`, `Account`, `prefetch={false}`), and `ThemeToggle`, a compact mobile top bar (`< md`) with brand mark and `ThemeToggle`, plus a sticky mobile bottom tab bar (`< md`, `h-16`, `pb-[env(safe-area-inset-bottom)]`, matching `<main>` bottom padding) with minimum 44x44px touch targets and `aria-current="page"` on the active route.
- **AC-5**: `PosterImage` uses Next.js `<Image unoptimized fill />` (matching `next.config.ts`) to render TMDB poster paths at 2:3 aspect ratio, resets error state whenever `posterPath` changes, and falls back cleanly to a styled typographic poster (warm dark gradient, film icon, `line-clamp-3` title, and release year) whenever `posterPath` is null or image loading fails, with zero external placeholder dependencies.
- **AC-6**: `MovieCard`, `MovieCardSkeleton`, `EmptyState`, and `ErrorState` are implemented in `apps/web/src/components/movie/` and `apps/web/src/components/feedback/`: `MovieCard` uses `<article>` with a stretched title `<Link>` (when `href` is provided) and a `relative z-10` flush `grid-cols-3` footer action strip (`min-h-11` per button, hidden when `onStatusChange` is omitted) for `Watchlist`, `Watched`, and `Dismiss` with per movie `aria-label`, `aria-pressed`, and toggle off sending `null`.
- **AC-7**: Server Component `apps/web/src/app/design-system/page.tsx` calls Next.js `notFound()` whenever `process.env.NODE_ENV === "production"` before rendering a named export client `<DesignSystemShowcase />` showcasing tokens, typography, primitives, `MovieCard` (with offline safe null and broken poster fallbacks and interactive action states), `EmptyState`, `ErrorState`, and `Skeleton` states toggled live via `ThemeToggle`; `pnpm check`, `pnpm --filter @movie-app/web typecheck`, and `pnpm --filter @movie-app/web build` pass with zero errors.

## Decision

**Chosen option**: Option 2: Warm Cinema Editorial design system with root `design.md`, Tailwind CSS v4 semantic tokens, shadcn/ui Radix primitives, `AppShell`, `MovieCard`, and dev only `/design-system` preview

Establish a dark first Warm Cinema Editorial visual system (Fraunces + Inter, obsidian/charcoal surfaces with amber gold accents, optional warm paper light mode via `next-themes`), install shadcn/ui Radix primitives with `lucide-react`, build `AppShell`, `PosterImage`, `MovieCard`, and feedback states in `apps/web`, and expose a local dev only `/design-system` showcase gated by `notFound()` in production.

**Implementation skills**: `vercel-react-best-practices` (`vercel-labs/agent-skills`, `.agents/skills/vercel-react-best-practices/`)

## Rationale

Reasoning and options: see [rationale.md](rationale.md).

## Feature design

### Visual tokens and palette (WCAG AA verified)

All tokens live as CSS custom properties in `apps/web/src/app/globals.css` with `@custom-variant dark (&:where(.dark, .dark *));`, `:root` dark defaults declared before `.light` overrides (`color-scheme: dark` / `color-scheme: light`), and `@import "tw-animate-css";`. In `@theme inline`, map semantic utilities cleanly without colliding with Tailwind v4's shared `--color-*` namespace (`--color-canvas`, `--color-surface`, `--color-elevated`, `--color-ink`, `--color-ink-secondary`, `--color-ink-muted`, `--color-accent`, `--color-accent-hover`, `--color-on-accent`, `--color-positive`, `--color-danger`, `--color-danger-bg`, `--color-border-subtle`, `--color-border-strong`, `--color-focus-ring`, `--color-scrim`) alongside shadcn standard CSS variable aliases (`--background`, `--foreground`, `--card`, `--popover`, `--primary`, `--primary-foreground`, `--secondary`, `--muted`, `--destructive`, `--border`, `--input`, `--ring`).

| Token | Dark mode (default `:root` / `.dark`) | Light mode (`.light`) | Usage and contrast note |
|---|---|---|---|
| `--bg-canvas` | `#0D0C0B` | `#FAF7F2` | Page background (`--background`) |
| `--bg-surface` | `#161412` | `#FFFFFF` | Cards (`MovieCard`), top bar, bottom tab bar (`--card`) |
| `--bg-elevated` | `#211E1B` | `#F2ECE3` | Popovers, dialogs, sheets, subtle hover fills (`--popover`) |
| `--bg-scrim` | `rgba(13, 12, 11, 0.72)` | `rgba(26, 23, 20, 0.56)` | Modal and sheet backdrop overlay |
| `--border-subtle` | `#2E2A26` | `#E3DBD0` | Card dividers and hairline borders (`--border`) |
| `--border-strong` | `#766D63` | `#8C8275` | Input borders and interactive outlines (`--input`, >= 3.35:1 on `--bg-elevated`) |
| `--text-primary` | `#F5F0E8` | `#1A1714` | Primary headings and body copy (`--foreground`, >= 16:1) |
| `--text-secondary` | `#B5ACA0` | `#544D45` | Recommendation reasons and metadata (>= 7.5:1) |
| `--text-muted` | `#8E8579` | `#6B6258` | Helper copy and captions (>= 4.57:1 on `--bg-elevated`) |
| `--accent-primary` | `#F0B429` | `#8C5600` | Primary CTAs, active tabs, star accents (`--primary`, >= 5.30:1 on `--bg-elevated`) |
| `--accent-primary-hover` | `#F6C652` | `#704400` | Hover state for primary actions |
| `--text-on-accent` | `#14110D` | `#FFFFFF` | Text on `--accent-primary` (`--primary-foreground`, >= 6.10:1) |
| `--status-positive` | `#5EC28A` | `#1B7A46` | Watched status and positive match indicators (>= 5.1:1) |
| `--status-danger` | `#F07167` | `#B92B22` | Error states and destructive text (>= 5.8:1) |
| `--status-danger-bg` | `#C93B32` | `#B92B22` | Destructive button fill with `#FFFFFF` text (`--destructive`, >= 5.05:1) |
| `--focus-ring` | `#F0B429` | `#8C5600` | 2px solid `focus-visible` outline with 2px offset (`--ring`) |

### Typography, spacing, and motion

- **Display font**: `Fraunces` (`next/font/google`, CSS variable `--font-fraunces` on `<html>`, weights `500`, `600`, `700`, aliased to `--font-display` in `@theme inline`) for page titles (`h1`, `h2`) and hero copy.
- **UI and body font**: `Inter` (`next/font/google`, CSS variable `--font-inter` on `<html>`, weights `400`, `500`, `600`, aliased to `--font-sans` in `@theme inline`) for navigation, `MovieCard` titles, AI reasons, buttons, and metadata.
- **Scale**: `display` (`2.25rem` / `1.15` leading / `-0.02em` tracking / `600` desktop; `1.75rem` / `1.2` mobile), `heading` (`1.375rem` / `1.25` / `-0.015em` / `600`), `card-title` (`1rem` / `1.35` / `0` / `600`), `body` (`0.9375rem` / `1.5` / `0` / `400`), `meta` (`0.8125rem` / `1.4` / `0` / `400`).
- **Breakpoints, grid, and spacing**: Tailwind defaults (`sm: 640px`, `md: 768px`, `lg: 1024px`, `xl: 1280px`); 4px base grid; page container `max-w-7xl mx-auto px-4 sm:px-6 lg:px-8`; poster card grids `grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4 sm:gap-6`.
- **Radius**: `rounded-xl` (`12px`) for `MovieCard` and dialogs, `rounded-lg` (`8px`) for buttons and inputs, `rounded-full` for badges and pills.
- **Reduced motion**: honor `prefers-reduced-motion: reduce` by disabling non essential hover lifts and skeleton shimmer animations.

### Component inventory and file layout (`apps/web/src/`)

All component modules use named exports only (Next.js App Router `page.tsx` and `layout.tsx` remain default exports per root `AGENTS.md` and `biome.json`).

| File | Exports | Role |
|---|---|---|
| `design.md` (repo root) | Markdown doc | Human and AI source of truth for tokens, typography, layout, and component rules |
| `apps/web/src/lib/utils.ts` | `cn` | `clsx` + `tailwind-merge` class merging helper |
| `apps/web/src/components/theme/theme-provider.tsx` | `ThemeProvider` | `next-themes` provider (`attribute="class"`, `defaultTheme="dark"`, `enableSystem={false}`) |
| `apps/web/src/components/theme/theme-toggle.tsx` | `ThemeToggle` | Hydration safe dark/light button (`type="button"`, `mounted` guard rendering a fixed 44px placeholder before mount, `aria-label` `"Switch to light mode"` / `"Switch to dark mode"`, `Sun`/`Moon` icons) |
| `apps/web/src/components/ui/*` | `Button` (`default`, `secondary`, `outline`, `ghost`, `destructive`, `link`; `sm`, `default`, `lg`, `icon` with `min-h-11` mobile targets), `Input`, `Dialog`, `Sheet` (`left`/`right`/`bottom`), `Tabs`, `Badge` (`default`, `secondary`, `outline`, `positive`, `danger`), `Skeleton`, `Toaster` (`sonner` synced to `useTheme().resolvedTheme`, mounted in `Providers`) | Accessible Radix / shadcn/ui primitives styled with semantic tokens |
| `apps/web/src/components/layout/app-shell.tsx` | `AppShell` | Mounted in `layout.tsx`: skip link to `<main id="main-content" tabIndex={-1}>`, desktop top navbar (`md+`) with brand mark (`Film` icon + `Reel`), links (`Feed` `/`, `Vibe` `/vibe`, `Watchlist` `/watchlist`, `Account` `/account`, `prefetch={false}`, exact `/` vs `startsWith` active matching), and `ThemeToggle`; compact mobile top bar (`< md`) with brand mark + `ThemeToggle`; sticky mobile bottom tab bar (`< md`, `h-16`, `z-40`, `pb-[env(safe-area-inset-bottom)]`) with matching `<main>` bottom padding (`pb-20 md:pb-8`) |
| `apps/web/src/components/movie/poster-image.tsx` | `PosterImage` | Props `{ posterPath: string | null; title: string; releaseYear?: number | null; size?: "w185" | "w342" | "w500"; alt?: string; priority?: boolean; className?: string }`; renders Next.js `<Image unoptimized fill />` at `aspect-[2/3]`, resets error state on `posterPath` change, falls back to typographic poster (`line-clamp-3` title) |
| `apps/web/src/components/movie/movie-card.tsx` | `MovieCard`, `MovieCardSkeleton` | Props `{ title: string; releaseYear?: number | null; runtimeMinutes?: number | null; posterPath: string | null; reason?: string | null; href?: string; status?: "watchlist" | "watched" | "dismissed" | null; onStatusChange?: (next: "watchlist" | "watched" | "dismissed" | null) => void; disabled?: boolean }`; `<article>` + stretched title `<Link>` + `relative z-10` flush `grid-cols-3` action strip (`Bookmark`, `Check`, `X`; `min-h-11`, `type="button"`, toggle off sends `null`, per movie `aria-label`, hidden when `onStatusChange` omitted) |
| `apps/web/src/components/feedback/empty-state.tsx` | `EmptyState` | Props `{ icon?: ReactNode; title: string; description: string; action?: ReactNode }` |
| `apps/web/src/components/feedback/error-state.tsx` | `ErrorState` | Props `{ title?: string; description: string; onRetry?: () => void; retryLabel?: string }`; accessible `role="alert"` panel with `type="button"` retry control |
| `apps/web/src/app/design-system/page.tsx` + `showcase.tsx` | default Server page + named `DesignSystemShowcase` | Server page calls `notFound()` when `NODE_ENV === "production"` before rendering client showcase with offline safe fixtures (`posterPath={null}` and forced broken path) and live `ThemeToggle` |

### Value sourcing

| Action | Value produced / displayed | Source |
|---|---|---|
| Theme initialization and toggle | Active color theme (`dark` or `light`) | `next-themes` persisted in `localStorage` (`defaultTheme="dark"`, `enableSystem={false}`) |
| Active navigation indicator | Highlighted nav item and `aria-current="page"` | Next.js `usePathname()` matched against static nav item `href` list (`/`, `/vibe`, `/watchlist`, `/account`) |
| Movie poster image URL | Rendered `<img>` `src` or fallback state | Derived from `posterPath` prop (`https://image.tmdb.org/t/p/${size}${posterPath}`) when non null, else built in typographic fallback using `title` and `releaseYear` props |
| Movie card metadata and reason | Title, release year, formatted runtime (`2h 15m`), 2 line reason | Plain typed component props passed by parent feature (`MovieCardProps`) |
| Quick action pressed state | `aria-pressed` and active icon styling on Watchlist / Watched / Dismiss | Controlled `status` prop (`"watchlist" | "watched" | "dismissed" | null`) plus callback props (`onStatusChange`) |
| `/design-system` production guard | 404 Not Found in production vs showcase in dev | `process.env.NODE_ENV === "production"` checked server side in `page.tsx` calling `notFound()` |

### Key invariants

- Every text and interactive color pairing in both dark and light modes meets WCAG AA contrast (>= 4.5:1 normal text, >= 3:1 large text and UI boundaries).
- Every interactive element has a visible `focus-visible` ring (`--focus-ring`) and minimum 44x44px hit area on mobile touch targets (bottom tab bar items and `MovieCard` icon buttons).
- `MovieCard` actions are always visible and tappable without relying on `:hover`.
- `PosterImage` never breaks layout or renders broken image icons when `posterPath` is null or fails to load (locks `aspect-[2/3]` and swaps cleanly to the typographic fallback).
- `/design-system` returns 404 in production builds (`NODE_ENV === "production"`).
- All components use named exports only (except Next.js required default exports in `page.tsx` and `layout.tsx`) and zero hardcoded hex colors outside `globals.css`.

### Security and accessibility model

- **Public vs private**: No authentication or user data fetching happens inside the UI foundation components; they are pure presentational primitives receiving typed props.
- **Dev route isolation**: `/design-system` is blocked via `notFound()` in production so internal showcase fixtures are never exposed or indexed.
- **Accessibility baseline**: Semantic landmarks (`<header>`, `<nav aria-label="...">`, `<main id="main-content">`), skip to content link, keyboard navigable Radix `Dialog` / `Sheet` / `Tabs` (focus trap, Escape close, arrow keys), `aria-pressed` on toggleable movie actions, and `role="alert"` on `ErrorState`.

### Configuration required

No new environment variables or secrets are required. New npm packages installed in `apps/web`: `lucide-react`, `next-themes`, `class-variance-authority`, `clsx`, `tailwind-merge`, `sonner`, `tw-animate-css`, and `@radix-ui/react-dialog`, `@radix-ui/react-tabs`, `@radix-ui/react-slot`.

### Critical test scenarios

- Happy path (theme and tokens): Opening `/design-system` in dev renders Warm Cinema Editorial dark mode by default with Fraunces and Inter fonts loaded, and clicking `ThemeToggle` switches to warm paper light mode and persists across reload without hydration errors, verifies **AC-1** and **AC-2**.
- Component and card states: `/design-system` renders all shadcn/ui primitives (`Button`, `Input`, `Dialog`, `Sheet`, `Tabs`, `Badge`, `Skeleton`, `Toaster`), `MovieCard` with 2 line reason and working Watchlist/Watched/Dismiss toggle states, `PosterImage` fallback when `posterPath` is null, `EmptyState`, and `ErrorState`, verifies **AC-3**, **AC-5**, and **AC-6**.
- Responsive shell and keyboard accessibility: On desktop (`>= 768px`) `AppShell` shows the top navbar; on mobile (`< 768px`) it shows the sticky bottom tab bar with >= 44px targets; Tab navigation reveals the skip link and moves cleanly through navbar, `MovieCard` actions, and Radix `Dialog` (Escape closes and restores focus), verifies **AC-4** and **AC-6**.
- Production route gate and build: In production mode (`NODE_ENV=production`), `/design-system` returns 404 (`notFound()`), and `pnpm check`, `pnpm --filter @movie-app/web typecheck`, and `pnpm --filter @movie-app/web build` exit 0, verifies **AC-7**.

## Build plan

Ordered for the project's **Tracer Bullet** approach: document the contract in `design.md` and install UI dependencies + semantic tokens first, stand up the shadcn/ui primitives and responsive `AppShell`, build the signature `PosterImage`, `MovieCard`, and feedback components, and wire the dev only `/design-system` showcase so the entire foundation can be verified live in a browser.

1. Write root `design.md`, install `lucide-react`, `next-themes`, `class-variance-authority`, `clsx`, `tailwind-merge`, `sonner`, `tw-animate-css`, and Radix primitives in `apps/web`, attach `--font-fraunces` and `--font-inter` on `<html>` in `apps/web/src/app/layout.tsx`, and define `@custom-variant dark`, dark/light semantic tokens, and shadcn variable aliases in `apps/web/src/app/globals.css`, satisfies **AC-1**, **AC-2**.
2. Add `apps/web/src/lib/utils.ts`, `ThemeProvider`, hydration safe `ThemeToggle`, theme synced `Toaster` in `Providers`, and shadcn/ui base primitives (`Button`, `Input`, `Dialog`, `Sheet`, `Tabs`, `Badge`, `Skeleton`) in `apps/web/src/components/ui/`, satisfies **AC-2**, **AC-3**.
3. Build responsive `AppShell` (skip link to `<main id="main-content" tabIndex={-1}>`, desktop top navbar, compact mobile top bar with `ThemeToggle`, sticky mobile bottom tab bar with safe area padding and `prefetch={false}` links), mount it in `apps/web/src/app/layout.tsx`, and remove the nested `<main>` from `apps/web/src/app/page.tsx`, satisfies **AC-4**.
4. Build `PosterImage` (Next.js `<Image unoptimized fill />` + error reset + built in typographic fallback), `MovieCard` + `MovieCardSkeleton` (`<article>` + stretched title link + flush `grid-cols-3` `min-h-11` action strip), `EmptyState`, and `ErrorState`, satisfies **AC-5**, **AC-6**.
5. Build the dev only Server Component `apps/web/src/app/design-system/page.tsx` (calling `notFound()` in production) and named export client `showcase.tsx` with offline safe fixtures, and verify `pnpm check`, `pnpm --filter @movie-app/web typecheck`, and `pnpm --filter @movie-app/web build` pass cleanly, satisfies **AC-7**.

## Consequences

**Positive**:
- Every future UI slice (auth, swipe onboarding, feed, watchlist, movie detail, vibe search, public SEO pages) shares one visual language, token set, and accessible component kit.
- Dark first warm cinema styling makes TMDB movie posters stand out while light mode stays available for daytime readers.
- Built in typographic fallback in `PosterImage` eliminates broken poster images in production and keeps `/design-system` working offline.

**Negative / tradeoffs**:
- Maintaining both dark and light modes means every new custom component must use semantic CSS tokens and be checked in both themes.
- Adding `Fraunces` alongside `Inter` adds one extra web font family compared to a single sans font (mitigated by `next/font/google` self hosting and subsetting).

**Neutral**:
- Navigation items (`Feed`, `Vibe`, `Watchlist`, `Account`) in `AppShell` point to their target routes (`/`, `/vibe`, `/watchlist`, `/account`), which Slices 1 through 5 will populate with real pages.

## Follow-up

- [ ] Run `/sync` after Feature 4 ships so root `AGENTS.md` carries a one line pointer to `design.md`.
- [ ] In Slice 1 (Features 5 and 7), connect `AppShell` account indicator and `MovieCard` quick actions to live auth state and TanStack Query mutations.
