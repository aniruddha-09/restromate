import { ScreenFallback } from "@/components/screen-state";

/** The gate sends each person from here to the first screen of their role. */
export default function Page() {
  return <ScreenFallback label="Loading" />;
}
