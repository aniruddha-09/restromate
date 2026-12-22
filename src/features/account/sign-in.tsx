"use client";

import { useState } from "react";
import { Button } from "@/components/button";
import { Field, Form } from "@/components/form";
import { Icon } from "@/components/icon";
import { accounts, MIN_PASSWORD } from "@/data/accounts";
import { Doorway } from "./doorway";

type Mode = "sign-in" | "create" | "forgot";

const titles: Record<Mode, string> = { "sign-in": "Sign in", create: "Create your account", forgot: "Forgot your password?" };
const submits: Record<Mode, string> = { "sign-in": "Sign in", create: "Create account", forgot: "Email me a link" };

export function SignIn() {
  const [expired] = useState(accounts.openedExpiredLink);
  const [mode, setMode] = useState<Mode>(expired ? "forgot" : "sign-in");
  // Carried from one form to the next, so nobody types it twice.
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const creating = mode === "create";

  if (sent) {
    return (
      <Doorway title="Check your email">
        {creating ? (
          <p className="mb-5 [overflow-wrap:anywhere]">We sent a link to <strong>{email}</strong>. Open it, then come back and sign in.</p>
        ) : (
          <p className="mb-5 [overflow-wrap:anywhere]">
            If <strong>{email}</strong> has an account, a link is on its way. Open it to choose a new password. It can take a few minutes, so check your spam folder too.
          </p>
        )}
        <Button size="large" className="w-full" onClick={() => { setSent(false); setMode("sign-in"); }}>Back to sign in</Button>
      </Doorway>
    );
  }

  return (
    <Doorway title={titles[mode]}>
      {mode === "forgot" && expired && (
        <p className="mb-4 flex items-start gap-2 bg-turmeric px-3 py-2.5 font-bold">
          <Icon name="clock" className="mt-0.5" />
          That link has expired or was already used. Ask for a new one.
        </p>
      )}
      {mode === "forgot" && <p className="mb-4">Enter your email and we will send you a link to choose a new one.</p>}
      <Form
        key={mode}
        submit={submits[mode]}
        onSubmit={async (values) => {
          setEmail(values.email);
          if (mode === "sign-in") return accounts.signIn(values.email, values.password);
          if (mode === "forgot") {
            await accounts.sendResetLink(values.email);
            setSent(true);
          } else if (!(await accounts.signUp(values.email, values.password))) setSent(true);
        }}
      >
        <Field label="Email" name="email" type="email" autoComplete="email" defaultValue={email} />
        {mode !== "forgot" && (
          <Field
            label="Password"
            name="password"
            type="password"
            autoComplete={creating ? "new-password" : "current-password"}
            minLength={creating ? MIN_PASSWORD : undefined}
            hint={creating ? `At least ${MIN_PASSWORD} characters` : undefined}
          />
        )}
      </Form>
      {mode === "sign-in" && (
        <button type="button" onClick={() => setMode("forgot")} className="mt-2 min-h-11 w-full font-bold underline underline-offset-4">
          Forgot your password?
        </button>
      )}
      <div className="mt-6 border-t border-dashed border-perforation pt-4">
        {mode !== "forgot" && <p className="mb-2">{creating ? "Already have an account?" : "New here?"}</p>}
        <Button className="w-full" onClick={() => setMode(mode === "sign-in" ? "create" : "sign-in")}>
          {mode === "sign-in" ? "Create an account" : mode === "create" ? "Sign in" : "Back to sign in"}
        </Button>
      </div>
    </Doorway>
  );
}
