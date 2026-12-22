import type { Metadata } from "next";
import Link from "next/link";
import { ScreenState } from "@/components/screen-state";

export const metadata: Metadata = { title: "Page not found, Restromate" };

export default function NotFound() {
  return (
    <main>
      <div className="rail h-6" />
      <ScreenState heading="h1" title="No such page" text="The address may be mistyped, or the page has moved.">
        <Link href="/tables" className="flex min-h-14 items-center justify-center rounded-control bg-ink text-2xl font-bold text-paper hover:bg-ink-soft">
          Go to tables
        </Link>
      </ScreenState>
    </main>
  );
}
