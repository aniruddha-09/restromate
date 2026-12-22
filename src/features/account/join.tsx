"use client";

import { useState } from "react";
import { Button } from "@/components/button";
import { accounts, type Membership } from "@/data/accounts";
import { useAccount } from "./account-provider";
import { Field, Form, Problem, useAttempt } from "@/components/form";
import { Doorway } from "./doorway";

const tab =
  "min-h-13 flex-1 border-b-4 border-transparent text-2xl font-bold aria-pressed:border-ink";

/** For someone with an account who does not work anywhere yet. */
export function JoinOrOpen() {
  const { refresh } = useAccount();
  const [opening, setOpening] = useState(false);
  return (
    <Doorway title="Where do you work?">
      <div role="group" aria-label="Join or open a restaurant" className="mb-5 flex">
        <button type="button" aria-pressed={!opening} onClick={() => setOpening(false)} className={tab}>Join a team</button>
        <button type="button" aria-pressed={opening} onClick={() => setOpening(true)} className={tab}>Open a restaurant</button>
      </div>
      <Form
        key={String(opening)}
        submit={opening ? "Open restaurant" : "Ask to join"}
        onSubmit={async ({ person, place }) => {
          await (opening ? accounts.createRestaurant(place, person) : accounts.joinRestaurant(place, person));
          await refresh();
        }}
      >
        <Field label="Your name" name="person" autoComplete="name" maxLength={60} />
        {opening ? (
          <Field key="name" label="Restaurant name" name="place" autoComplete="organization" maxLength={60} hint="You will be its manager." />
        ) : (
          <Field key="code" label="Restaurant code" name="place" autoComplete="off" autoCapitalize="characters" spellCheck={false} hint="Your manager can find it on the Staff screen." />
        )}
      </Form>
      <SignOutRow />
    </Doorway>
  );
}

export function WaitingForApproval({ membership }: { membership: Membership }) {
  const { refresh } = useAccount();
  const { busy, problem, attempt } = useAttempt();
  return (
    <Doorway title={`Almost there, ${membership.name}`}>
      <p role="status" className="mb-5 text-2xl leading-snug">
        A manager at <strong>{membership.restaurantName}</strong> needs to approve you and choose your role. This page opens by itself when they do.
      </p>
      <Problem text={problem} />
      <Button
        size="large"
        className="w-full"
        disabled={busy}
        onClick={() =>
          attempt(async () => {
            await accounts.cancelRequest();
            await refresh();
          })
        }
      >
        Cancel my request
      </Button>
      <SignOutRow />
    </Doorway>
  );
}

function SignOutRow() {
  return (
    <div className="mt-6 border-t border-dashed border-perforation pt-4">
      <Button className="w-full" onClick={() => void accounts.signOut()}>Sign out</Button>
    </div>
  );
}
