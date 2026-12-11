# Verify: design system and UI foundation · spec 0003 · updated 2026-12-11
_Steps derived from spec 0003 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

## UI / manual
- [x] Open `http://localhost:3000/design-system` in dev → renders dark Warm Cinema Editorial theme by default with `Fraunces` and `Inter` fonts and zero hydration warnings → AC-1, AC-2
- [x] Click `ThemeToggle` in header → switches to warm paper light mode, persists across reload, and syncs `Toaster` theme → AC-2
- [x] Interact with `Button`, `Input` (`aria-invalid` error), `Badge`, `Tabs`, `Dialog` (Escape closes and restores focus), `Sheet`, and `Toaster` on `/design-system` → AC-3
- [x] Inspect desktop (`>= 768px`) vs mobile (`375px` and `320px`) viewports → desktop top navbar switches to compact mobile top bar + sticky bottom tab bar (`>= 44px` targets), skip link focuses `#main-content`, and 2 column `MovieCard` grid has zero horizontal overflow → AC-4, AC-6
- [x] Confirm `PosterImage` renders built in typographic fallback for both `posterPath={null}` and forced broken poster path → AC-5
- [x] Toggle `Watchlist`, `Watched`, and `Dismiss` on `MovieCard` → updates `aria-pressed`, per movie `aria-label`, and clicking active button clears status (`null`); confirm read only card hides action bar and `EmptyState`/`ErrorState` (`role="alert"`) render cleanly → AC-6

## Commands
- [x] `pnpm check && pnpm -r typecheck && pnpm --filter @movie-app/web build` → passes with 0 errors → AC-7
- [x] Start built app (`pnpm --filter @movie-app/web start`) and request `/design-system` → returns HTTP 404 (`notFound()` in production) → AC-7

## Acceptance-criteria coverage
- AC-1 covered by dev showcase + `design.md` · AC-2 covered by dark/light theme toggle step · AC-3 covered by primitives step · AC-4 covered by responsive shell and skip link step · AC-5 covered by `PosterImage` fallback step · AC-6 covered by `MovieCard` actions and feedback states step · AC-7 covered by build and production 404 steps
