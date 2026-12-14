import { Film } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/components/feedback/empty-state";
import { Button } from "@/components/ui/button";

export default function MovieNotFoundPage() {
  return (
    <div className="mx-auto max-w-xl py-12">
      <EmptyState
        icon={<Film className="h-6 w-6" aria-hidden="true" />}
        title="Movie not found"
        description="We could not find that film in our catalog. It may have been moved or the link may be incorrect."
        action={
          <Button asChild>
            <Link href="/" prefetch={false}>
              Back to feed
            </Link>
          </Button>
        }
      />
    </div>
  );
}
