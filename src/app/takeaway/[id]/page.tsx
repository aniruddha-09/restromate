import type { Metadata } from "next";
import { Suspense } from "react";
import { ScreenFallback } from "@/components/screen-state";
import { TakeawayPad } from "@/features/takeaway/takeaway-pad";

export const metadata: Metadata = { title: "Takeaway order, Restromate" };

export default function Page() {
  return (
    <Suspense fallback={<ScreenFallback label="Loading order" />}>
      <TakeawayPad />
    </Suspense>
  );
}
