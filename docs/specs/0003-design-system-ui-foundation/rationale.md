# 0003. Rationale: Warm Cinema Editorial design system and UI foundation

## Context

The Movie Recommendation App is a public consumer web app on mobile and desktop browsers (`apps/web`, Next.js 15 App Router, React 19, Tailwind CSS v4, shadcn/ui Radix primitives from Spec 0001). Across Slices 1 through 7, the app will render sign in flows, a swipe onboarding deck, a personalized recommendation feed with AI reasons, Letterboxd CSV upload, a watchlist, movie detail pages, natural language vibe search, public share links, and SEO landing pages.

Without an agreed visual language, token palette, typography pairing, responsive navigation shell, and `MovieCard` anatomy up front, each slice would invent its own spacing, button styles, dark/light contrast, and card layouts. That drift is especially costly on a media app where movie posters carry strong colors, AI reasons need calm readability, and WCAG AA accessibility (contrast, keyboard navigation, touch target sizing, ARIA labels) is a project rule in `AGENTS.md`.

## Options considered

### Option 1: Minimal Tailwind tokens and shadcn/ui primitives only

Write `design.md`, define color and font tokens in `globals.css`, and install shadcn/ui base primitives (`Button`, `Input`, `Dialog`, `Tabs`, `Badge`, `Skeleton`), deferring `AppShell`, `PosterImage`, and `MovieCard` to Slice 1.

**Pros**:
- Smallest Feature 4 footprint and fastest build.
- Avoids designing `MovieCard` before live TMDB feed data exists.

**Cons**:
- Leaves Feature 4's scope goal ("responsive mobile and desktop layout primitives, movie card patterns") unfinished until Slice 1.
- Forces Slice 1 (Feature 7) to design layout navigation and poster cards alongside swipe onboarding and AI feed generation.

### Option 2: Warm Cinema Editorial design system with root `design.md`, Tailwind CSS v4 semantic tokens, shadcn/ui Radix primitives, `AppShell`, `MovieCard`, and dev only `/design-system` preview

Establish a dark first Warm Cinema Editorial aesthetic (warm obsidian surfaces, warm ivory text, amber gold accent, optional warm paper light mode via `next-themes`, Fraunces display serif paired with Inter UI sans), install shadcn/ui Radix primitives with `lucide-react`, build `AppShell`, `PosterImage` (with built in typographic fallback), `MovieCard`, `EmptyState`, and `ErrorState`, and expose a dev only `/design-system` preview route gated by `notFound()` in production.

**Pros**:
- Delivers every foundational UI primitive once so Slices 1 through 7 stay visually cohesive and accessible out of the box.
- Warm dark surfaces let colorful movie posters stand out without harsh cold glare, while light mode remains one click away.
- The dev only `/design-system` route lets you and `/check verify` visually inspect contrast, keyboard focus, dark/light toggling, and card states immediately.

**Cons**:
- Supporting both dark and light modes requires checking semantic tokens in both themes on future components.
- Slightly larger Feature 4 build than tokens only.

### Option 3: Single theme dark only crisp minimal system with custom CSS components

Lock the app to dark mode only with a single sans font (`Inter`) and custom lightweight components instead of Radix / shadcn/ui primitives.

**Pros**:
- Zero light theme maintenance and smallest bundle size.
- Single font family simplifies the type scale.

**Cons**:
- Drops daytime light mode readability for users who prefer light backgrounds.
- Hand rolling accessible focus traps, keyboard navigation, and screen reader announcements for dialogs, sheets, and tabs is error prone compared to Radix primitives already chosen in Spec 0001.

## Rationale

Option 2 aligns directly with the project's consumer media goals, `AGENTS.md` accessibility rules, and your design choices:

- **Warm Cinema Editorial palette (dark first with optional light toggle)**: Movie posters are the visual focal point of every screen. Warm obsidian (`#0D0C0B`) and charcoal (`#161412`) surfaces frame posters naturally like a cinema room, while amber gold accents (`#F0B429` on dark, `#9E6300` on light) give a distinct identity that passes WCAG AA contrast in both themes.
- **Fraunces + Inter typography**: Pairing an editorial serif for page titles with a clean humanist sans for UI controls and 2 line AI reasons gives the app film journal warmth without hurting small text legibility.
- **Vertical 2:3 `MovieCard` with always visible quick actions**: Surfacing the 2 line recommendation reason directly below the poster keeps the app's core differentiator visible at a glance, and non hover icon buttons ensure mobile touch users have the exact same quick controls as desktop users.
- **Top navbar on desktop + sticky bottom tab bar on mobile**: Keeps the four primary destinations (`Feed`, `Vibe`, `Watchlist`, `Account`) one tap away on phones while leaving maximum horizontal room for multi column poster grids on desktop.
- **Root `design.md` + dev only `/design-system` + built in typographic poster fallback**: Places `design.md` at the repo root where workflow skills look for it, gives `/check verify` a real page to test locally without exposing it in production (`notFound()`), and solves missing TMDB posters offline and in production with one reusable `PosterImage` fallback.
