import type { Metadata } from "next";
import { Suspense } from "react";
import { TakeOrder } from "@/features/tables/take-order";

export const metadata: Metadata = { title: "Order, Pass" };

export default function Page({ params }: PageProps<"/tables/[id]/order">) {
  return (
    <Suspense fallback={<p role="status" className="p-8">Loading table</p>}>
      {params.then(({ id }) => (
        <TakeOrder key={id} tableId={id} />
      ))}
    </Suspense>
  );
}
