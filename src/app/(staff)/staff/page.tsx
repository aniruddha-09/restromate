import type { Metadata } from "next";
import { StaffScreen } from "@/features/account/staff-screen";

export const metadata: Metadata = { title: "Staff, Restromate" };

export default function Page() {
  return <StaffScreen />;
}
