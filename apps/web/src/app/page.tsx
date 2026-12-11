export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col items-start justify-center gap-4 px-6 py-16">
      <h1 className="text-3xl font-semibold tracking-tight">Movie Recommendation App</h1>
      <p className="text-neutral-400">
        Monorepo scaffold is running. Next.js web app, NestJS API, BullMQ worker, Drizzle database
        package, and generated OpenAPI client are wired and ready for the first vertical slice.
      </p>
    </main>
  );
}
