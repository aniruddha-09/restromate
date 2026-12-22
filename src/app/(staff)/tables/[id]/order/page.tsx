import type { Metadata } from "next";
import { Suspense } from "react";
import { ScreenFallback } from "@/components/screen-state";
import { TakeOrder } from "@/features/tables/take-order";

export const metadata: Metadata = { title: "Order, Restromate" };

export default function Page() {
  return (
    <Suspense fallback={<ScreenFallback label="Loading table" />}>
      <TakeOrder />
    </Suspense>
  );
}
