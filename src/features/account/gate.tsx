"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { Button } from "@/components/button";
import { ScreenFallback } from "@/components/screen-state";
import { redirectFor, type Role } from "@/domain/access";
import { useAccount } from "./account-provider";
import { Doorway } from "./doorway";
import { JoinOrOpen, WaitingForApproval } from "./join";
import { NewPassword } from "./new-password";
import { SignIn } from "./sign-in";

/**
 * Decides what this person sees: sign in, join a restaurant, wait, or their screens.
 * This is for convenience. The database makes the same checks, and those cannot be skipped.
 */
export function Gate({ children }: { children: React.ReactNode }) {
  const { account, refresh } = useAccount();
  switch (account.status) {
    case "loading":
      return <ScreenFallback label="Loading" />;
    case "unconnected":
      return (
        <Doorway title="Not connected yet">
          <p>Add the Supabase address and publishable key to this site&apos;s settings, then deploy it again. The README lists the steps.</p>
        </Doorway>
      );
    case "error":
      return (
        <Doorway title="Could not connect">
          <p className="mb-5">The server did not answer. Check your connection.</p>
          <Button look="primary" size="large" className="w-full" onClick={() => void refresh()}>Try again</Button>
        </Doorway>
      );
    case "signed-out":
      return <SignIn />;
    case "new-password":
      return <NewPassword />;
    case "signed-in":
      if (!account.membership) return <JoinOrOpen />;
      if (!account.membership.role) return <WaitingForApproval membership={account.membership} />;
      return <OwnScreens role={account.membership.role}>{children}</OwnScreens>;
  }
}

function OwnScreens({ role, children }: { role: Role; children: React.ReactNode }) {
  const router = useRouter();
  const target = redirectFor(role, usePathname());
  useEffect(() => {
    if (target) router.replace(target);
  }, [router, target]);
  return target ? <ScreenFallback label="Loading" /> : children;
}
