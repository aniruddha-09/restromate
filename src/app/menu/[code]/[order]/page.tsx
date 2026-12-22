import type { Metadata } from "next";
import { Suspense } from "react";
import { ScreenFallback } from "@/components/screen-state";
import { FollowOrder } from "@/features/online/follow-order";

export const metadata: Metadata = { title: "Your order", description: "Follow your order." };

export default function Page() {
  return (
    <Suspense fallback={<ScreenFallback label="Loading" />}>
      <FollowOrder />
    </Suspense>
  );
}
