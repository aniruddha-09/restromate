"use client";

import { Field, Form } from "@/components/form";
import { accounts, MIN_PASSWORD } from "@/data/accounts";
import { useAccount } from "./account-provider";
import { Doorway } from "./doorway";

/** For someone who opened the link in a password email. */
export function NewPassword() {
  const { refresh } = useAccount();
  return (
    <Doorway title="Choose a new password">
      <Form
        submit="Save password"
        onSubmit={async ({ password }) => {
          await accounts.chooseNewPassword(password);
          await refresh();
        }}
      >
        <Field
          label="New password"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={MIN_PASSWORD}
          hint={`At least ${MIN_PASSWORD} characters. Other devices using this account will be signed out within an hour.`}
        />
      </Form>
    </Doorway>
  );
}
