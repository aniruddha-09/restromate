import type { Metadata } from "next";
import { Suspense } from "react";
import { ScreenFallback } from "@/components/screen-state";
import { CustomerMenu } from "@/features/online/customer-menu";

export const metadata: Metadata = { title: "Order online", description: "See the menu and order for pickup." };

export default function Page() {
  return (
    <Suspense fallback={<ScreenFallback label="Loading" />}>
      <CustomerMenu />
    </Suspense>
  );
}
