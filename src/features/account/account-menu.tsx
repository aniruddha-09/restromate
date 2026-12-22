"use client";

import { useState } from "react";
import { Button } from "@/components/button";
import { Dialog } from "@/components/dialog";
import { accounts } from "@/data/accounts";
import { roleNames } from "@/domain/access";
import { countOf } from "@/domain/describe";
import { SoundSetting } from "@/features/orders/order-bell";
import { useApp } from "@/store/provider";
import { useMember } from "./account-provider";

export function AccountMenu() {
  const member = useMember();
  const unsaved = useApp((s) => s.unsaved);
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button look="onDark" className="max-w-52" onClick={() => setOpen(true)}>
        <span className="sr-only">Account, </span>
        <span className="truncate">{member.name}</span>
      </Button>
      {open && (
        <Dialog title={member.name} onClose={() => setOpen(false)}>
          <p className="mb-5 text-2xl">{roleNames[member.role]} at {member.restaurantName}</p>
          <SoundSetting />
          {unsaved > 0 && <p className="mb-4 font-bold text-tomato">{countOf(unsaved, "change")} not saved yet. Signing out now would lose {unsaved === 1 ? "it" : "them"}.</p>}
          <Button look="primary" size="large" className="w-full" onClick={() => void accounts.signOut()}>Sign out</Button>
        </Dialog>
      )}
    </>
  );
}
