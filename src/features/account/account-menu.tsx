"use client";

import { useState } from "react";
import { Button } from "@/components/button";
import { Dialog } from "@/components/dialog";
import { accounts } from "@/data/accounts";
import { roleNames } from "@/domain/access";
import { useMember } from "./account-provider";

export function AccountMenu({ onReset }: { onReset: () => void }) {
  const member = useMember();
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
          <div className="flex flex-col gap-3">
            <Button look="primary" size="large" onClick={() => void accounts.signOut()}>Sign out</Button>
            {/* Until orders move to the shared database, each browser still has sample orders. */}
            <Button
              size="large"
              onClick={() => {
                onReset();
                setOpen(false);
              }}
            >
              Reset sample orders
            </Button>
          </div>
        </Dialog>
      )}
    </>
  );
}
