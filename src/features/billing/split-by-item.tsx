"use client";

import { useState } from "react";
import { Button } from "@/components/button";
import { Dialog } from "@/components/dialog";
import { Quantity } from "@/components/quantity";
import type { Bill } from "@/domain/billing";
import { formatMoney } from "@/domain/money";
import type { ItemShare, Order } from "@/domain/types";

/** Pick a person, then say how many of each dish they are paying for. */
export function SplitByItem({
  bill,
  order,
  onSave,
  onClose,
}: {
  bill: Bill;
  order: Order;
  onSave: (shares: ItemShare[]) => void;
  onClose: () => void;
}) {
  const [shares, setShares] = useState<ItemShare[]>(() =>
    order.split?.kind === "items"
      ? order.split.shares
      : Array.from({ length: order.type === "dine-in" ? Math.min(20, Math.max(2, order.guests)) : 2 }, () => ({})),
  );
  const [person, setPerson] = useState(0);

  const taken = (id: string) => shares.reduce((sum, s) => sum + (s[id] ?? 0), 0);
  const left = bill.items.reduce((sum, i) => sum + i.quantity - taken(i.id), 0);
  const food = (share: ItemShare) => bill.items.reduce((sum, i) => sum + i.unitPrice * (share[i.id] ?? 0), 0);
  const set = (id: string, quantity: number) =>
    setShares(shares.map((s, index) => (index === person ? { ...s, [id]: quantity } : s)));

  return (
    <Dialog wide title="Who is paying for what?" onClose={onClose}>
      <div role="group" aria-label="Person" className="mb-4 flex flex-wrap gap-2">
        {shares.map((share, index) => (
          <button
            key={index}
            type="button"
            aria-pressed={index === person}
            onClick={() => setPerson(index)}
            className="min-h-14 rounded-control border-2 border-line px-3.5 text-left leading-tight font-bold aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-paper"
          >
            Person {index + 1}
            <span className="block font-medium">{formatMoney(food(share))}</span>
          </button>
        ))}
        {shares.length < 20 && (
          <Button className="min-h-14" onClick={() => { setShares([...shares, {}]); setPerson(shares.length); }}>Add person</Button>
        )}
      </div>
      <ul className="mb-4">
        {bill.items.map((item) => {
          const mine = shares[person][item.id] ?? 0;
          const free = item.quantity - taken(item.id);
          return (
            <li key={item.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-dashed border-perforation py-2">
              <span className="min-w-0 flex-1 basis-44 leading-tight">
                <strong className="block text-2xl leading-tight">{item.name}</strong>
                {formatMoney(item.unitPrice)}
                {item.quantity > 1 && " each"},{" "}
                {free === 0 ? "all taken" : <strong className="text-tomato">{free} of {item.quantity} left</strong>}
              </span>
              <Quantity label={`${item.name} for person ${person + 1}`} value={mine} min={0} max={mine + free} onChange={(q) => set(item.id, q)} />
            </li>
          );
        })}
      </ul>
      {left > 0 && (
        <Button
          className="mb-3 w-full"
          onClick={() =>
            setShares(
              shares.map((s, index) =>
                index === person
                  ? Object.fromEntries(bill.items.map((i) => [i.id, (s[i.id] ?? 0) + i.quantity - taken(i.id)]))
                  : s,
              ),
            )
          }
        >
          Give everything left to person {person + 1}
        </Button>
      )}
      <Button look="primary" size="large" className="w-full" disabled={left > 0} onClick={() => onSave(shares.filter((s) => food(s) > 0))}>
        {left > 0 ? `${left} left to assign` : "Use this split"}
      </Button>
      <p className="mt-2 text-lg">Discount, tax and tip are shared in proportion to the food.</p>
    </Dialog>
  );
}
