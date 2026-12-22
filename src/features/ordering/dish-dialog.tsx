"use client";

import { useId, useState } from "react";
import { Button } from "@/components/button";
import { Dialog } from "@/components/dialog";
import { Quantity } from "@/components/quantity";
import { addItem, updateDraft } from "@/domain/actions";
import { formatMoney } from "@/domain/money";
import type { Id, MenuItem, OrderItem } from "@/domain/types";
import { useApp } from "@/store/provider";

export interface DishChoice {
  dish: MenuItem;
  /** Set when changing an item that is already on the order but not yet sent. */
  item?: OrderItem;
}

const quickNotes = ["Less spicy", "Extra spicy", "No onion", "No garlic"];

export function DishDialog({ choice, orderId, onClose }: { choice: DishChoice; orderId: Id; onClose: () => void }) {
  const { dish, item } = choice;
  const run = useApp((s) => s.run);
  const [quantity, setQuantity] = useState(item?.quantity ?? 1);
  const [note, setNote] = useState(item?.note ?? "");
  const noteId = useId();

  const parts = note.split(",").map((n) => n.trim()).filter(Boolean);
  const toggle = (quick: string) =>
    setNote((parts.includes(quick) ? parts.filter((p) => p !== quick) : [...parts, quick]).join(", "));

  return (
    <Dialog title={dish.name} onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          run(
            "Saved",
            (d, ctx) =>
              item
                ? updateDraft(d, { orderId, itemId: item.id, quantity, note })
                : addItem(d, { orderId, menuItemId: dish.id, quantity, note }, ctx),
            { quiet: true },
          );
          onClose();
        }}
      >
        <div className="mb-5 flex items-center justify-between gap-4">
          <span className="text-2xl font-semibold">Quantity</span>
          <Quantity label={`Quantity of ${dish.name}`} value={quantity} onChange={setQuantity} />
        </div>
        <label htmlFor={noteId} className="text-2xl font-semibold">Note for the kitchen</label>
        <input
          id={noteId}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={80}
          autoComplete="off"
          className="mt-2 min-h-13 w-full rounded-control border-2 border-ink px-3 text-2xl"
        />
        <div className="mt-3 mb-6 flex flex-wrap gap-2">
          {quickNotes.map((quick) => (
            <button
              key={quick}
              type="button"
              aria-pressed={parts.includes(quick)}
              onClick={() => toggle(quick)}
              className="min-h-11 rounded-control border-2 border-line px-3 font-semibold aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-paper"
            >
              {quick}
            </button>
          ))}
        </div>
        <Button type="submit" look="primary" size="large" className="w-full">
          {item ? "Save changes" : `Add ${quantity}, ${formatMoney(dish.price * quantity)}`}
        </Button>
      </form>
    </Dialog>
  );
}
