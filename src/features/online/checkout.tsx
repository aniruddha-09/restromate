"use client";

import { Button } from "@/components/button";
import { Dialog } from "@/components/dialog";
import { Field, Form } from "@/components/form";
import { ordering } from "@/data/ordering";
import { checkCart, priceCart, type CartLine } from "@/domain/cart";
import { formatMoney } from "@/domain/money";
import { formatRate } from "@/domain/settings";
import type { Id, MenuItem } from "@/domain/types";

export function Checkout({
  code,
  orderId,
  menu,
  gst,
  cart,
  onChange,
  onRefresh,
  onClose,
  onPlaced,
}: {
  code: string;
  orderId: Id;
  menu: MenuItem[];
  gst?: number;
  cart: CartLine[];
  onChange: (cart: CartLine[]) => void;
  onRefresh: () => Promise<void>;
  onClose: () => void;
  onPlaced: () => void;
}) {
  const { lines, gone } = checkCart(cart, menu);
  const bill = priceCart(lines, menu, gst);
  const remove = (line: CartLine) => onChange(cart.filter((l) => l !== line));

  return (
    <Dialog title="Your order" onClose={onClose}>
      <ul className="mb-3 border-t-2 border-ink">
        {lines.map((line, index) => (
          <li key={line.menuItemId} className="border-b border-dashed border-perforation py-2.5">
            <div className="flex items-baseline gap-2 text-2xl font-semibold">
              <span className="font-bold text-tomato">{line.quantity}</span>
              <span className="min-w-0 flex-1 leading-tight [overflow-wrap:anywhere]">{line.name}</span>
              <span>{formatMoney(bill.items[index].unitPrice * line.quantity)}</span>
            </div>
            <input
              aria-label={`Note for ${line.name}`}
              placeholder="Note, such as less spicy"
              value={line.note}
              maxLength={80}
              autoComplete="off"
              onChange={(e) => onChange(cart.map((l) => (l === line ? { ...l, note: e.target.value } : l)))}
              className="mt-1.5 min-h-11 w-full rounded-control border-2 border-line px-3 placeholder:text-ink-soft"
            />
          </li>
        ))}
        {gone.map((line) => (
          <li key={line.menuItemId} className="flex items-center justify-between gap-3 border-b border-dashed border-perforation py-2.5">
            <span className="text-tomato"><strong className="block text-2xl leading-tight">{line.name}</strong>No longer available, not included</span>
            <Button aria-label={`Remove ${line.name}`} onClick={() => remove(line)}>Remove</Button>
          </li>
        ))}
      </ul>
      {lines.length === 0 ? (
        <Button look="primary" size="large" className="w-full" onClick={onClose}>Back to the menu</Button>
      ) : (
        <>
          <dl className="mb-5">
            <Row label="Food" amount={bill.subtotal} />
            {bill.gst > 0 && <Row label={`GST ${formatRate(bill.gst)}`} amount={bill.cgst + bill.sgst} />}
            <Row label="Total at pickup" amount={bill.total} className="mt-1 text-[1.75rem] font-bold" />
          </dl>
          <Form
            submit="Place order"
            onSubmit={async ({ customer, phone }) => {
              const items = lines.map(({ menuItemId, quantity, note }) => ({ menuItemId, quantity, note }));
              try {
                await ordering.place(code, { id: orderId, customer, phone, items, subtotal: bill.subtotal });
              } catch (error) {
                // The menu may be what changed, so show the newest one beside the message.
                await onRefresh();
                throw error;
              }
              onPlaced();
            }}
          >
            <Field label="Your name" name="customer" maxLength={40} autoComplete="name" />
            <Field label="Phone number" name="phone" type="tel" maxLength={24} autoComplete="tel" hint="Only for the restaurant, in case they need to call you." />
          </Form>
        </>
      )}
    </Dialog>
  );
}

function Row({ label, amount, className = "" }: { label: string; amount: number; className?: string }) {
  return (
    <div className={`flex justify-between gap-3 ${className}`}>
      <dt>{label}</dt>
      <dd>{formatMoney(amount)}</dd>
    </div>
  );
}
