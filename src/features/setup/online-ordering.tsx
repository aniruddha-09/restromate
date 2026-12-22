"use client";

import { useState } from "react";
import { Button } from "@/components/button";
import { Problem, useAttempt } from "@/components/form";
import { Icon } from "@/components/icon";
import { accounts } from "@/data/accounts";
import { useAccount, useMember } from "@/features/account/account-provider";

export function OnlineOrdering() {
  const { orderCode, orderingOpen } = useMember();
  const { refresh } = useAccount();
  const { busy, problem, attempt } = useAttempt();
  const [copied, setCopied] = useState(false);
  const title = <h2 className="mb-3 text-3xl font-bold">Online ordering</h2>;

  if (!orderCode) {
    return (
      <section className="bg-paper p-5 shadow-ticket">
        {title}
        <p>The database needs an update first. Run <strong>0005_online_ordering.sql</strong> in Supabase, then refresh this page.</p>
      </section>
    );
  }

  const link = `${window.location.origin}/menu/${orderCode}`;
  return (
    <section className="bg-paper p-5 shadow-ticket">
      {title}
      <p role="status" className={`mb-4 flex items-center gap-2 px-3 py-2.5 text-2xl font-bold ${orderingOpen ? "bg-ink text-paper" : "bg-steel-light"}`}>
        <Icon name={orderingOpen ? "check" : "close"} />
        {orderingOpen ? "Taking orders" : "Not taking orders"}
      </p>
      <p className="mb-4">
        Customers order for pickup and pay when they collect. You accept or reject each order on the Orders or Takeaway screen,
        so turn this off when nobody is there to answer.
      </p>
      <Problem text={problem} />
      <Button
        look={orderingOpen ? "outline" : "primary"}
        size="large"
        className="w-full"
        aria-disabled={busy}
        onClick={() =>
          !busy &&
          attempt(async () => {
            await accounts.setOnlineOrdering(!orderingOpen);
            await refresh();
          })
        }
      >
        {orderingOpen ? "Stop taking orders" : "Start taking orders"}
      </Button>
      <h3 className="mt-6 mb-1 text-2xl font-bold">Link for customers</h3>
      <a href={link} target="_blank" className="block py-2.5 font-semibold underline underline-offset-4 [overflow-wrap:anywhere]">{link}</a>
      <Button
        className="mt-2 w-full"
        onClick={() =>
          attempt(async () => {
            await navigator.clipboard.writeText(link);
            setCopied(true);
          })
        }
      >
        Copy link
      </Button>
      <p role="status" className="mt-2 font-bold empty:hidden">{copied && "Copied. Share it on WhatsApp, Instagram or Google Maps."}</p>
    </section>
  );
}
