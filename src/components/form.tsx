"use client";

import { useId, useState } from "react";
import { AccountError } from "@/data/accounts";
import { RuleError } from "@/domain/actions";
import { Button } from "./button";
import { Icon } from "./icon";

export function Field({ label, hint, ...props }: { label: string; hint?: string } & React.ComponentProps<"input">) {
  const id = useId();
  return (
    <div className="mb-4">
      <label htmlFor={id} className="mb-1 block font-bold">{label}</label>
      <input
        id={id}
        required
        aria-describedby={hint ? `${id}-hint` : undefined}
        className="min-h-13 w-full rounded-control border-2 border-ink bg-paper px-3 text-2xl"
        {...props}
      />
      {hint && <p id={`${id}-hint`} className="mt-1 text-lg text-ink-soft">{hint}</p>}
    </div>
  );
}

/** Runs something that may fail, and keeps the message to show if it does. */
export function useAttempt() {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  async function attempt(work: () => Promise<void>) {
    setBusy(true);
    setProblem("");
    try {
      await work();
    } catch (error) {
      const readable = error instanceof AccountError || error instanceof RuleError;
      if (!readable) console.error(error);
      setProblem(readable ? error.message : "That did not work. Try again.");
    } finally {
      setBusy(false);
    }
  }
  return { busy, problem, attempt };
}

export function Problem({ text }: { text: string }) {
  return (
    <div role="alert">
      {text && (
        <p className="mb-4 flex items-start gap-2 font-bold text-tomato">
          <Icon name="alert" className="mt-0.5" />
          {text}
        </p>
      )}
    </div>
  );
}

export function Form({
  submit,
  onSubmit,
  children,
}: {
  submit: string;
  onSubmit: (values: Record<string, string>) => Promise<void>;
  children: React.ReactNode;
}) {
  const { busy, problem, attempt } = useAttempt();
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (busy) return;
        const values = Object.fromEntries([...new FormData(event.currentTarget)].map(([k, v]) => [k, String(v)]));
        void attempt(() => onSubmit(values));
      }}
    >
      {children}
      <Problem text={problem} />
      <Button type="submit" look="primary" size="large" className="w-full" aria-disabled={busy}>
        {busy ? "One moment" : submit}
      </Button>
    </form>
  );
}
