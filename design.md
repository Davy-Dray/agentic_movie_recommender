# Reel Design System (`design.md`)

**Source**: Spec [0003-design-system-ui-foundation](docs/specs/0003-design-system-ui-foundation/index.md)
**Token source of truth**: [apps/web/src/app/globals.css](apps/web/src/app/globals.css)

## Character: Warm Cinema Editorial

Reel feels like an intimate arthouse cinema lounge paired with a crisp film journal. Warm obsidian and charcoal surfaces frame vibrant movie posters without cold blue glare, amber gold highlights carry primary actions and editorial accents, and an optional warm paper light mode keeps daytime reading effortless.

## Build mandate

- Never use hardcoded hex colors in components; consume semantic Tailwind v4 tokens (`bg-canvas`, `bg-surface`, `bg-elevated`, `text-ink`, `text-ink-secondary`, `text-ink-muted`, `bg-accent`, `text-on-accent`, `border-subtle`, `border-strong`, `text-positive`, `text-danger`, `bg-danger-bg`).
- Support both dark mode (default) and light mode (`next-themes` class strategy) on every new surface and verify WCAG AA contrast (>= 4.5:1 normal text, >= 3:1 large text and interactive outlines) in both themes.
- Keep every interactive target keyboard operable with a visible 2px `--focus-ring` outline and minimum 44x44px touch area on mobile.
- Never hide core actions behind `:hover`; mobile touch users must see and tap every primary control.
- Ship complete product surfaces with loading (`Skeleton`), empty (`EmptyState`), and error (`ErrorState`) states.

## Token overview (authoritative values live in `apps/web/src/app/globals.css`)

- **Surfaces**: `--bg-canvas` (`#0D0C0B` dark / `#FAF7F2` light), `--bg-surface` (`#161412` / `#FFFFFF`), `--bg-elevated` (`#211E1B` / `#F2ECE3`), `--bg-scrim` (`rgba(13, 12, 11, 0.72)` / `rgba(26, 23, 20, 0.56)`).
- **Borders**: `--border-subtle` (`#2E2A26` / `#E3DBD0`), `--border-strong` (`#766D63` / `#8C8275`).
- **Text**: `--text-primary` (`#F5F0E8` / `#1A1714`), `--text-secondary` (`#B5ACA0` / `#544D45`), `--text-muted` (`#8E8579` / `#6B6258`).
- **Accents & status**: `--accent-primary` (`#F0B429` / `#8C5600`), `--accent-primary-hover` (`#F6C652` / `#704400`), `--text-on-accent` (`#14110D` / `#FFFFFF`), `--status-positive` (`#5EC28A` / `#1B7A46`), `--status-danger` (`#F07167` / `#B92B22`), `--status-danger-bg` (`#C93B32` / `#B92B22`), `--focus-ring` (`#F0B429` / `#8C5600`).

## Typography

Loaded via `next/font/google` on `<html>` (`--font-fraunces` and `--font-inter`, aliased to `--font-display` and `--font-sans` in `globals.css`):

| Role | Font | Size | Line height | Tracking | Weight |
|---|---|---|---|---|---|
| `display` | `Fraunces` | `2.25rem` desktop / `1.75rem` mobile | `1.15` / `1.2` | `-0.02em` | `600` |
| `heading` | `Fraunces` | `1.375rem` | `1.25` | `-0.015em` | `600` |
| `card-title` | `Inter` | `1rem` | `1.35` | `0` | `600` |
| `body` | `Inter` | `0.9375rem` | `1.5` | `0` | `400` |
| `meta` | `Inter` | `0.8125rem` | `1.4` | `0` | `400` |

## Spacing, breakpoints, and radius

- **Base grid**: 4px increments.
- **Breakpoints**: Tailwind defaults (`sm: 640px`, `md: 768px`, `lg: 1024px`, `xl: 1280px`).
- **Page container**: `max-w-7xl mx-auto px-4 sm:px-6 lg:px-8`.
- **Poster grid**: `grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4 sm:gap-6`.
- **Radius**: `rounded-xl` (12px) for cards and overlays, `rounded-lg` (8px) for buttons and inputs, `rounded-full` for badges and pills.
- **Motion**: Honor `prefers-reduced-motion: reduce` by disabling hover lifts and shimmer animations.

## Core layout and component rules

- **`AppShell`**: Mounted in `apps/web/src/app/layout.tsx`. Provides a skip to content link targeting `<main id="main-content" tabIndex={-1}>`, desktop top navbar (`md+`) with brand mark, 4 primary links (`Feed`, `Vibe`, `Watchlist`, `Account`, `prefetch={false}`), and `ThemeToggle`; compact mobile top bar (`< md`) with brand mark and `ThemeToggle`; and sticky mobile bottom tab bar (`< md`, `h-16`, `pb-[env(safe-area-inset-bottom)]`) with matching bottom padding on `<main>`.
- **`PosterImage`**: Uses Next.js `<Image unoptimized fill />` at `aspect-[2/3]`, resets error state when `posterPath` changes, and falls back to a built in typographic poster (warm dark gradient, film icon, `line-clamp-3` title, release year) when `posterPath` is null or fails to load.
- **`MovieCard`**: Renders `<article>` with `PosterImage`, stretched title `<Link>` (when `href` is provided, avoiding nested interactive elements), year/runtime meta, optional 2 line AI reason block, and a `relative z-10` flush `grid-cols-3` footer strip (`Bookmark`, `Check`, `X`, each `w-full min-h-11`, per movie `aria-label`, `aria-pressed`, toggle off sends `null`, hidden when `onStatusChange` is omitted).
- **Primitives & feedback**: `Button`, `Input`, `Dialog`, `Sheet`, `Tabs`, `Badge`, `Skeleton`, `Toaster` (`sonner`), `EmptyState`, and `ErrorState` (`role="alert"`), all using named exports only.
