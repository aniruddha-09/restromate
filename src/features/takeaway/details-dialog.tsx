"use client";

import { useState } from "react";
import { Choice } from "@/components/choice";
import { Dialog } from "@/components/dialog";
import { Field, Form } from "@/components/form";
import { formatTime } from "@/domain/describe";
import { changeTakeaway, startTakeaway, type TakeawayOrder } from "@/domain/takeaway";
import type { Id } from "@/domain/types";
import { useCheckedRun } from "@/store/use-checked-run";

const times = ["15", "20", "30", "45", "60"];

/** Takes a new order's details, or changes them on an order already started. */
export function DetailsDialog({ order, onStarted, onClose }: { order?: TakeawayOrder; onStarted?: (id: Id) => void; onClose: () => void }) {
  const checkedRun = useCheckedRun();
  const kept = order?.pickupAt;
  const [ready, setReady] = useState(kept ? "keep" : "none");
  return (
    <Dialog title={order ? "Change details" : "New takeaway"} onClose={onClose}>
      <Form
        submit={order ? "Save details" : "Choose dishes"}
        onSubmit={async ({ customer, phone }) => {
          const chosen = Date.now() + Number(ready) * 60_000;
          const pickupAt = ready === "keep" ? kept! : ready === "none" ? null : chosen;
          const details = { customer, phone, pickupAt };
          if (order) {
            checkedRun("Details saved", (db) => changeTakeaway(db, order.id, details));
            return onClose();
          }
          let id = "";
          checkedRun(
            `Takeaway for ${customer.trim()}`,
            (db, ctx) => {
              const next = startTakeaway(db, details, ctx);
              id = next.orders[next.orders.length - 1].id;
              return next;
            },
            { quiet: true },
          );
          onClose();
          onStarted?.(id);
        }}
      >
        <Field label="Customer name" name="customer" defaultValue={order?.customer} maxLength={40} autoComplete="off" autoFocus={!order} />
        <Field label="Phone number, if you have it" name="phone" type="tel" required={false} defaultValue={order?.phone} maxLength={24} autoComplete="off" />
        <Choice
          legend="Ready for pickup"
          name="ready"
          value={ready}
          onChange={setReady}
          options={[
            ...(kept ? [{ value: "keep", label: `Keep ${formatTime(kept)}` }] : []),
            { value: "none", label: "No set time" },
            ...times.map((m) => ({ value: m, label: `${m} min` })),
          ]}
        />
      </Form>
    </Dialog>
  );
}
