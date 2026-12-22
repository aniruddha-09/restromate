"use client";

import { useState } from "react";
import { Button } from "@/components/button";
import { accounts } from "@/data/accounts";
import { Field, Form } from "@/components/form";
import { Doorway } from "./doorway";

const MIN_PASSWORD = 8;

export function SignIn() {
  const [creating, setCreating] = useState(false);
  const [sentTo, setSentTo] = useState("");

  if (sentTo) {
    return (
      <Doorway title="Check your email">
        <p className="mb-5">We sent a link to <strong>{sentTo}</strong>. Open it, then come back and sign in.</p>
        <Button size="large" className="w-full" onClick={() => { setSentTo(""); setCreating(false); }}>Back to sign in</Button>
      </Doorway>
    );
  }

  return (
    <Doorway title={creating ? "Create your account" : "Sign in"}>
      <Form
        key={String(creating)}
        submit={creating ? "Create account" : "Sign in"}
        onSubmit={async ({ email, password }) => {
          if (!creating) await accounts.signIn(email, password);
          else if (!(await accounts.signUp(email, password))) setSentTo(email);
        }}
      >
        <Field label="Email" name="email" type="email" autoComplete="email" />
        <Field
          label="Password"
          name="password"
          type="password"
          autoComplete={creating ? "new-password" : "current-password"}
          minLength={creating ? MIN_PASSWORD : undefined}
          hint={creating ? `At least ${MIN_PASSWORD} characters` : undefined}
        />
      </Form>
      <div className="mt-6 border-t border-dashed border-perforation pt-4">
        <p className="mb-2">{creating ? "Already have an account?" : "New here?"}</p>
        <Button className="w-full" onClick={() => setCreating(!creating)}>
          {creating ? "Sign in" : "Create an account"}
        </Button>
      </div>
    </Doorway>
  );
}
