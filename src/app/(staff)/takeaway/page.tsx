import type { Metadata } from "next";
import { TakeawayScreen } from "@/features/takeaway/takeaway-screen";

export const metadata: Metadata = { title: "Takeaway, Restromate" };

export default function Page() {
  return <TakeawayScreen />;
}
