import type { Metadata } from "next";
import { Suspense } from "react";
import { BillingScreen } from "@/features/billing/billing-screen";

export const metadata: Metadata = { title: "Billing, Pass" };

export default function Page({ params }: PageProps<"/billing/[[...order]]">) {
  return (
    <Suspense fallback={<p role="status" className="p-8">Loading bills</p>}>
      {params.then(({ order }) => (
        <BillingScreen orderId={order?.[0]} />
      ))}
    </Suspense>
  );
}
