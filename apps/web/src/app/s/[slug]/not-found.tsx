import { Link2Off } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/components/feedback/empty-state";
import { Button } from "@/components/ui/button";

export default function SharedLinkNotFoundPage() {
  return (
    <div className="mx-auto max-w-xl py-12">
      <EmptyState
        icon={<Link2Off className="h-6 w-6" aria-hidden="true" />}
        title="Shared link unavailable"
        description="This share link may have been revoked by its owner or the URL may be incorrect."
        action={
          <Button asChild>
            <Link href="/" prefetch={false}>
              Explore Reel
            </Link>
          </Button>
        }
      />
    </div>
  );
}
