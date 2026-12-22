import type { Metadata } from "next";
import { FloorPlan } from "@/features/tables/floor-plan";

export const metadata: Metadata = { title: "Tables, Restromate" };

export default function Page() {
  return <FloorPlan />;
}
