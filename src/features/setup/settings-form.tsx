"use client";

import { useState } from "react";
import { Field, Form } from "@/components/form";
import { accounts } from "@/data/accounts";
import type { Settings } from "@/domain/settings";

/** Whole numbers everywhere past this point, so 2.5% cannot turn into 2.4999%. */
const toBasisPoints = (percent: string) => Math.round(Number(percent) * 100);

export function SettingsForm({ settings }: { settings: Settings }) {
  const [saved, setSaved] = useState(false);
  return (
    <section className="bg-paper p-5 shadow-ticket">
      <h2 className="mb-4 text-3xl font-bold">GST and late orders</h2>
      <Form
        submit="Save settings"
        onSubmit={async ({ gst, warning, late }) => {
          setSaved(false);
          await accounts.saveSettings({ gst: toBasisPoints(gst), warningMinutes: Number(warning), lateMinutes: Number(late) });
          setSaved(true);
        }}
      >
        <Field
          key={`gst ${settings.gst}`}
          label="GST rate, %"
          name="gst"
          type="number"
          inputMode="decimal"
          min={0}
          max={40}
          step={0.5}
          defaultValue={settings.gst / 100}
          hint="Half is shown as CGST and half as SGST. Use 0 if you do not charge GST. A new rate applies to orders started from now on. Orders already open keep theirs."
        />
        <div className="grid grid-cols-2 gap-4">
          <Field key={`warning ${settings.warningMinutes}`} label="Warn after, minutes" name="warning" type="number" inputMode="numeric" min={1} max={179} defaultValue={settings.warningMinutes} />
          <Field key={`late ${settings.lateMinutes}`} label="Late after, minutes" name="late" type="number" inputMode="numeric" min={2} max={180} defaultValue={settings.lateMinutes} />
        </div>
        <p className="-mt-2 mb-4 text-lg text-ink-soft">Kitchen tickets, tables and the order board change colour at these times.</p>
      </Form>
      <p role="status" className="mt-3 font-bold empty:hidden">{saved && "Saved on every device."}</p>
    </section>
  );
}
