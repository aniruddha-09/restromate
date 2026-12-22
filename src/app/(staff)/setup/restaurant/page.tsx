import type { Metadata } from "next";
import { SetupScreen } from "@/features/setup/setup-screen";

export const metadata: Metadata = { title: "Restaurant setup, Restromate" };

export default function Page() {
  return <SetupScreen section="restaurant" />;
}
