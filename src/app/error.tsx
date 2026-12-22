"use client";

import { useEffect } from "react";
import { Button } from "@/components/button";
import { ScreenState } from "@/components/screen-state";

export default function ScreenError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <main>
      <div className="rail h-6" />
      <ScreenState heading="h1" title="This screen stopped working" text="Everything already saved is safe. Try opening the screen again.">
        <Button look="primary" size="large" onClick={retry}>Try again</Button>
      </ScreenState>
    </main>
  );
}
