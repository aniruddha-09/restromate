import type { Metadata } from "next";
import { Suspense } from "react";
import { ScreenFallback } from "@/components/screen-state";
import { BillingScreen } from "@/features/billing/billing-screen";

export const metadata: Metadata = { title: "Billing, Restromate" };

export default function Page() {
  return (
    <Suspense fallback={<ScreenFallback label="Loading bills" />}>
      <BillingScreen />
    </Suspense>
  );
}
