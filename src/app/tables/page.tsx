import type { Metadata } from "next";
import { FloorPlan } from "@/features/tables/floor-plan";

export const metadata: Metadata = { title: "Tables, Pass" };

export default function Page() {
  return <FloorPlan />;
}
