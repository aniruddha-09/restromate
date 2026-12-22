import type { Metadata } from "next";
import { KitchenScreen } from "@/features/kitchen/kitchen-screen";

export const metadata: Metadata = { title: "Kitchen, Restromate" };

export default function Page() {
  return <KitchenScreen />;
}
