"use client";

import { Bookmark, Film, Sparkles } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import {
  MovieCard,
  MovieCardSkeleton,
  type MovieLibraryStatus,
} from "@/components/movie/movie-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const SAMPLE_MOVIES = [
  {
    id: "in-the-mood",
    title: "In the Mood for Love",
    releaseYear: 2000,
    runtimeMinutes: 98,
    posterPath: null,
    reason:
      "Luminous 1960s Hong Kong atmosphere and aching restraint matching your top rated slow burns.",
  },
  {
    id: "dune-part-two",
    title: "Dune: Part Two",
    releaseYear: 2024,
    runtimeMinutes: 166,
    posterPath: "http://127.0.0.1:1/forced-fallback.jpg",
    reason: "Monumental sound design and mythic scale aligned with your sci fi favorites.",
  },
  {
    id: "aftersun",
    title: "Aftersun",
    releaseYear: 2022,
    runtimeMinutes: 102,
    posterPath: null,
    reason: "Sun drenched memory piece with devastating emotional clarity and tender framing.",
  },
] as const;

const SWATCHES = [
  { name: "Canvas", className: "bg-canvas border-border-subtle" },
  { name: "Surface", className: "bg-surface border-border-subtle" },
  { name: "Elevated", className: "bg-elevated border-border-subtle" },
  { name: "Accent", className: "bg-accent border-transparent" },
  { name: "Positive", className: "bg-positive border-transparent" },
  { name: "Danger", className: "bg-danger-bg border-transparent" },
] as const;

export function DesignSystemShowcase() {
  const [statuses, setStatuses] = useState<Record<string, MovieLibraryStatus | null>>({
    "in-the-mood": "watchlist",
    "dune-part-two": "watched",
    aftersun: null,
  });

  return (
    <div className="space-y-12 py-4">
      <header className="space-y-3 border-b border-border-subtle pb-8">
        <Badge variant="default">Dev only preview</Badge>
        <h1 className="font-display text-3xl leading-tight font-semibold tracking-tight text-ink sm:text-4xl">
          Warm Cinema Editorial Design System
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-ink-secondary">
          Live showcase of semantic color tokens, Fraunces and Inter typography, accessible Radix
          primitives, MovieCard states, and feedback patterns. Use the theme toggle in the header to
          inspect dark and light modes.
        </p>
      </header>

      {/* Color tokens */}
      <section aria-labelledby="tokens-heading" className="space-y-4">
        <h2 id="tokens-heading" className="font-display text-2xl font-semibold tracking-tight">
          Color tokens
        </h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {SWATCHES.map((swatch) => (
            <div
              key={swatch.name}
              className="flex flex-col gap-2 rounded-xl border border-border-subtle bg-surface p-3"
            >
              <div className={`h-14 w-full rounded-lg border ${swatch.className}`} />
              <span className="text-xs font-medium text-ink">{swatch.name}</span>
            </div>
          ))}
        </div>
      </section>

      {/* Typography */}
      <section aria-labelledby="type-heading" className="space-y-4">
        <h2 id="type-heading" className="font-display text-2xl font-semibold tracking-tight">
          Typography
        </h2>
        <div className="space-y-4 rounded-xl border border-border-subtle bg-surface p-6">
          <p className="font-display text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
            Display — Fraunces 600
          </p>
          <p className="font-display text-xl font-semibold tracking-tight text-ink">
            Section Heading — Fraunces 600
          </p>
          <p className="text-base font-semibold text-ink">Card Title — Inter 600</p>
          <p className="text-sm leading-relaxed text-ink-secondary">
            Body copy in Inter 400. Clear recommendation reasons stay effortless to read in both
            warm obsidian dark mode and warm paper light mode.
          </p>
          <p className="text-xs text-ink-muted">Metadata — 2024 · 2h 46m · Science Fiction</p>
        </div>
      </section>

      {/* Controls & Overlays */}
      <section aria-labelledby="controls-heading" className="space-y-4">
        <h2 id="controls-heading" className="font-display text-2xl font-semibold tracking-tight">
          Controls, tabs, and overlays
        </h2>
        <div className="space-y-6 rounded-xl border border-border-subtle bg-surface p-6">
          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={() => toast.success("Saved to your watchlist")}>Primary</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="outline">Outline</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="destructive">Delete account</Button>
            <Button variant="link">Text link</Button>
            <Button size="icon" aria-label="Bookmark favorite">
              <Bookmark className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="default">Top pick</Badge>
            <Badge variant="secondary">Sci Fi</Badge>
            <Badge variant="outline">2h 46m</Badge>
            <Badge variant="positive">Watched</Badge>
            <Badge variant="danger">Rate limited</Badge>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="vibe-input" className="block text-sm font-medium text-ink">
                Vibe prompt
              </label>
              <Input id="vibe-input" placeholder="Rainy neon thriller set in Tokyo..." />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="invalid-input" className="block text-sm font-medium text-ink">
                Invalid field example
              </label>
              <Input
                id="invalid-input"
                aria-invalid="true"
                aria-describedby="invalid-input-error"
                defaultValue="not-an-email"
              />
              <p id="invalid-input-error" className="text-xs text-danger">
                Enter a valid email address.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Dialog>
              <DialogTrigger asChild>
                <Button variant="outline">Open dialog</Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Delete account</DialogTitle>
                  <DialogDescription>
                    Your profile and share links will be hidden immediately and permanently purged
                    after 30 days.
                  </DialogDescription>
                </DialogHeader>
                <DialogFooter>
                  <Button variant="secondary">Cancel</Button>
                  <Button
                    variant="destructive"
                    onClick={() => toast("Soft delete scheduled (30 day grace period)")}
                  >
                    Schedule deletion
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>

            <Sheet>
              <SheetTrigger asChild>
                <Button variant="outline">Open sheet</Button>
              </SheetTrigger>
              <SheetContent side="right">
                <SheetHeader>
                  <SheetTitle>Filter recommendations</SheetTitle>
                  <SheetDescription>
                    Keyboard focus stays trapped inside until you close or press Escape.
                  </SheetDescription>
                </SheetHeader>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Badge variant="secondary">Drama</Badge>
                  <Badge variant="secondary">Thriller</Badge>
                  <Badge variant="secondary">Under 2 hours</Badge>
                </div>
              </SheetContent>
            </Sheet>
          </div>

          <Tabs defaultValue="feed">
            <TabsList>
              <TabsTrigger value="feed">For you</TabsTrigger>
              <TabsTrigger value="vibe">Vibe search</TabsTrigger>
              <TabsTrigger value="watchlist">Watchlist</TabsTrigger>
            </TabsList>
            <TabsContent value="feed">
              <p className="text-sm text-ink-secondary">
                Personalized picks ranked from your swipe deck and Letterboxd history.
              </p>
            </TabsContent>
            <TabsContent value="vibe">
              <p className="text-sm text-ink-secondary">
                Natural language mood search powered by Gemini embeddings.
              </p>
            </TabsContent>
            <TabsContent value="watchlist">
              <p className="text-sm text-ink-secondary">
                Films you saved to watch tonight, shareable via read only links.
              </p>
            </TabsContent>
          </Tabs>
        </div>
      </section>

      {/* MovieCard grid */}
      <section aria-labelledby="cards-heading" className="space-y-4">
        <h2 id="cards-heading" className="font-display text-2xl font-semibold tracking-tight">
          MovieCard and Skeleton states
        </h2>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-6 lg:grid-cols-4 xl:grid-cols-5">
          {SAMPLE_MOVIES.map((movie) => (
            <MovieCard
              key={movie.id}
              title={movie.title}
              releaseYear={movie.releaseYear}
              runtimeMinutes={movie.runtimeMinutes}
              posterPath={movie.posterPath}
              reason={movie.reason}
              href={`/movies/${movie.id}`}
              status={statuses[movie.id] ?? null}
              onStatusChange={(next) => {
                setStatuses((prev) => ({ ...prev, [movie.id]: next }));
                toast(next ? `${movie.title}: marked ${next}` : `${movie.title}: cleared status`);
              }}
            />
          ))}
          <MovieCard
            title="Past Lives"
            releaseYear={2023}
            runtimeMinutes={106}
            posterPath={null}
            reason="Read only card without action bar (used on public share links)."
          />
          <MovieCardSkeleton />
        </div>
      </section>

      {/* Feedback states */}
      <section aria-labelledby="feedback-heading" className="space-y-4">
        <h2 id="feedback-heading" className="font-display text-2xl font-semibold tracking-tight">
          Empty and error states
        </h2>
        <div className="grid gap-6 md:grid-cols-2">
          <EmptyState
            icon={<Film className="h-6 w-6" />}
            title="Your watchlist is empty"
            description="Bookmark films from your recommendation feed or vibe search to build a queue for tonight."
            action={
              <Button onClick={() => toast("Navigated to recommendations")}>
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                Explore recommendations
              </Button>
            }
          />
          <ErrorState
            title="Could not load recommendations"
            description="Our movie catalog took too long to respond. Your taste profile is safe, try refreshing."
            onRetry={() => toast("Retrying request...")}
          />
        </div>
      </section>
    </div>
  );
}
