"use client";

import { useId, useRef, useState } from "react";
import { Button } from "@/components/button";
import { Icon } from "@/components/icon";
import { Quantity } from "@/components/quantity";
import { adjustBill, closeFreeBill, hasUnservedFood, recordPayment, type BillChange } from "@/domain/actions";
import { billShares, calculateBill, cashSuggestions } from "@/domain/billing";
import { formatMoney, parseMoney, percentOf } from "@/domain/money";
import type { Order, Paise, Payment } from "@/domain/types";
import { useApp } from "@/store/provider";
import { methodNames } from "./receipt";
import { SplitByItem } from "./split-by-item";

const choice =
  "min-h-12 min-w-12 rounded-control border-2 border-line bg-paper px-3.5 font-bold aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-paper disabled:opacity-60";

/** Payments cannot be undone, so a double tap must not also pay the next share. */
const DOUBLE_TAP = 600;

export function PaymentPanel({ order, title }: { order: Order; title: string }) {
  const run = useApp((s) => s.run);
  const [assigning, setAssigning] = useState(false);
  const lastPaid = useRef(-DOUBLE_TAP);
  const bill = calculateBill(order);
  const shares = billShares(order);
  const locked = order.payments.length > 0;
  const adjust = (change: BillChange) => run("Bill updated", (db) => adjustBill(db, order.id, change), { quiet: true });

  const nextUnpaid = shares?.findIndex((s) => !s.payment && s.amount > 0) ?? -1;
  const [picked, setPicked] = useState<number | null>(null);
  const person = picked !== null && shares?.[picked] && !shares[picked].payment ? picked : nextUnpaid;
  const amount = shares ? (shares[person]?.amount ?? 0) : bill.due;
  const blocked = order.type === "dine-in" && hasUnservedFood(order);

  return (
    <div className="flex flex-col gap-7 print:hidden">
      {locked ? (
        <p className="bg-steel-light px-4 py-3">The first payment is in, so the discount, tip and split are locked.</p>
      ) : (
        <>
          <Discount order={order} subtotal={bill.subtotal} onChange={(discount) => adjust({ discount })} />
          <Tip taxable={bill.taxable} tip={bill.tip} onChange={(tip) => adjust({ tip })} />
          <section>
            <h2 className="mb-2 text-2xl font-bold">Split the bill</h2>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" aria-pressed={!order.split} className={choice} onClick={() => adjust({ split: null })}>One payment</button>
              <button
                type="button"
                aria-pressed={order.split?.kind === "equal"}
                className={choice}
                onClick={() => adjust({ split: { kind: "equal", people: order.type === "dine-in" ? Math.min(20, Math.max(2, order.guests)) : 2 } })}
              >
                Equally
              </button>
              <button type="button" aria-pressed={order.split?.kind === "items"} className={choice} onClick={() => setAssigning(true)}>By item</button>
              {order.split?.kind === "equal" && (
                <Quantity label="People" value={order.split.people} min={2} max={20} onChange={(people) => adjust({ split: { kind: "equal", people } })} />
              )}
            </div>
          </section>
        </>
      )}

      <section aria-label="Payment">
        {shares && (
          <ul className="mb-5 grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-2">
            {shares.map((share, index) => (
              <li key={index}>
                <button
                  type="button"
                  aria-pressed={index === person}
                  disabled={!!share.payment || share.amount === 0}
                  onClick={() => setPicked(index)}
                  className="w-full rounded-control border-2 border-line bg-paper px-3.5 py-2 text-left leading-snug disabled:bg-steel-light aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-paper"
                >
                  Person {index + 1}
                  <strong className="block text-2xl leading-tight">{formatMoney(share.amount)}</strong>
                  <span className="flex items-center gap-1.5">
                    {share.payment ? <><Icon name="check" />Paid, {methodNames[share.payment.method]}</> : share.amount === 0 ? "Nothing to pay" : "To pay"}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <p className="text-2xl font-semibold">{shares && person >= 0 ? `Person ${person + 1} pays` : "To pay"}</p>
        <p aria-live="polite" className="mb-4 text-[4rem] leading-none font-bold">{formatMoney(amount)}</p>
        {blocked ? (
          <p className="flex items-center gap-2 bg-turmeric px-4 py-3 font-semibold">
            <Icon name="clock" />
            Some food has not been served yet. You can take payment after that.
          </p>
        ) : bill.due === 0 ? (
          <Button look="primary" size="large" className="w-full" onClick={() => run(`${title} closed, nothing to pay`, (db, ctx) => closeFreeBill(db, order.id, ctx))}>
            Close the bill, nothing to pay
          </Button>
        ) : (
          <TakePayment
            // A new share or amount starts with an empty form.
            key={`${person}-${amount}`}
            amount={amount}
            onPay={(method, cashReceived) => {
              if (performance.now() - lastPaid.current < DOUBLE_TAP) return;
              lastPaid.current = performance.now();
              run(
                `${title}: ${formatMoney(amount)} by ${methodNames[method] === "UPI" ? "UPI" : method}`,
                (db, ctx) =>
                  recordPayment(db, { orderId: order.id, method, amount, cashReceived, person: shares ? person : undefined }, ctx),
              );
            }}
          />
        )}
        <Button size="large" className="mt-3 w-full" onClick={() => window.print()}>
          <Icon name="receipt" />
          Print bill
        </Button>
      </section>
      {assigning && (
        <SplitByItem
          bill={bill}
          order={order}
          onClose={() => setAssigning(false)}
          onSave={(kept) => {
            setPicked(null);
            adjust({ split: { kind: "items", shares: kept } });
            setAssigning(false);
          }}
        />
      )}
    </div>
  );
}

function Discount({ order, subtotal, onChange }: { order: Order; subtotal: Paise; onChange: (discount: Order["discount"]) => void }) {
  const { discount } = order;
  const isPreset = discount?.kind === "percent" && [500, 1000, 1500].includes(discount.basisPoints);
  const [custom, setCustom] = useState(discount !== null && !isPreset);
  const [unit, setUnit] = useState<"percent" | "amount">(discount?.kind ?? "percent");
  const pick = (next: Order["discount"]) => {
    setCustom(false);
    onChange(next);
  };
  return (
    <section>
      <h2 className="mb-2 text-2xl font-bold">Discount</h2>
      <div className="flex flex-wrap gap-2">
        <button type="button" aria-pressed={!discount && !custom} className={choice} onClick={() => pick(null)}>None</button>
        {[5, 10, 15].map((p) => (
          <button
            key={p}
            type="button"
            aria-pressed={!custom && discount?.kind === "percent" && discount.basisPoints === p * 100}
            className={choice}
            onClick={() => pick({ kind: "percent", basisPoints: p * 100 })}
          >
            {p}%
          </button>
        ))}
        <button type="button" aria-pressed={custom} className={choice} onClick={() => setCustom(true)}>Other</button>
      </div>
      {custom && (
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <div role="group" aria-label="Discount in" className="flex gap-2">
            <button type="button" aria-pressed={unit === "percent"} aria-label="Percent" className={choice} onClick={() => setUnit("percent")}>%</button>
            <button type="button" aria-pressed={unit === "amount"} aria-label="Rupees" className={choice} onClick={() => setUnit("amount")}>₹</button>
          </div>
          <AmountForm
            key={unit}
            label={unit === "percent" ? "Discount percent" : "Discount in rupees"}
            button="Apply"
            max={unit === "percent" ? 10_000 : subtotal}
            tooHigh={unit === "percent" ? "Up to 100%" : `Up to ${formatMoney(subtotal)}`}
            // Hundredths of a percent and hundredths of a rupee are read the same way.
            onSubmit={(value) =>
              onChange(value === 0 ? null : unit === "percent" ? { kind: "percent", basisPoints: value } : { kind: "amount", amount: value })
            }
          />
        </div>
      )}
    </section>
  );
}

function Tip({ taxable, tip, onChange }: { taxable: Paise; tip: Paise; onChange: (tip: Paise) => void }) {
  // Suggested tips are whole rupees.
  const suggest = (percent: number) => Math.round(percentOf(taxable, percent * 100) / 100) * 100;
  const presets = [5, 10].map((percent) => ({ percent, amount: suggest(percent) }));
  const [custom, setCustom] = useState(tip > 0 && !presets.some((p) => p.amount === tip));
  return (
    <section>
      <h2 className="mb-2 text-2xl font-bold">Tip</h2>
      <div className="flex flex-wrap gap-2">
        <button type="button" aria-pressed={tip === 0 && !custom} className={choice} onClick={() => { setCustom(false); onChange(0); }}>None</button>
        {presets.map((p) => (
          <button key={p.percent} type="button" aria-pressed={!custom && tip > 0 && tip === p.amount} className={choice} onClick={() => { setCustom(false); onChange(p.amount); }}>
            {p.percent}%, {formatMoney(p.amount)}
          </button>
        ))}
        <button type="button" aria-pressed={custom} className={choice} onClick={() => setCustom(true)}>Other</button>
      </div>
      {custom && (
        <div className="mt-3">
          <AmountForm label="Tip in rupees" button="Add" onSubmit={onChange} />
        </div>
      )}
    </section>
  );
}

function AmountForm({
  label,
  button,
  max,
  tooHigh,
  onSubmit,
}: {
  label: string;
  button: string;
  max?: number;
  tooHigh?: string;
  onSubmit: (value: number) => void;
}) {
  const id = useId();
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        const value = parseMoney(text);
        if (value === null) setError("Enter a number, such as 50");
        else if (max !== undefined && value > max) setError(tooHigh ?? "Too high");
        else {
          setError("");
          onSubmit(value);
        }
      }}
    >
      <label htmlFor={id} className="sr-only">{label}</label>
      <input
        id={id}
        value={text}
        onChange={(e) => setText(e.target.value)}
        inputMode="decimal"
        autoComplete="off"
        aria-invalid={error !== ""}
        aria-describedby={`${id}-error`}
        className="min-h-12 w-32 rounded-control border-2 border-ink bg-paper px-3 text-2xl aria-invalid:border-tomato"
      />
      <Button type="submit" className="min-h-12">{button}</Button>
      <p id={`${id}-error`} aria-live="polite" className="font-bold text-tomato">{error}</p>
    </form>
  );
}

function TakePayment({ amount, onPay }: { amount: Paise; onPay: (method: Payment["method"], cashReceived?: Paise) => void }) {
  const cashId = useId();
  const [method, setMethod] = useState<Payment["method"]>("upi");
  const [cash, setCash] = useState("");
  const received = parseMoney(cash);
  const enough = received !== null && received >= amount;
  const ready = method !== "cash" || enough;

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (ready) onPay(method, method === "cash" ? (received ?? undefined) : undefined);
      }}
    >
      <div role="group" aria-label="Paid by" className="mb-3 grid grid-cols-3 gap-2">
        {(["upi", "card", "cash"] as const).map((m) => (
          <button key={m} type="button" aria-pressed={method === m} onClick={() => setMethod(m)} className={`${choice} min-h-14 text-2xl`}>
            {methodNames[m]}
          </button>
        ))}
      </div>
      {method === "cash" && (
        <div className="mb-3 bg-steel-light p-4">
          <label htmlFor={cashId} className="font-bold">Cash received, in rupees</label>
          <input
            id={cashId}
            value={cash}
            onChange={(e) => setCash(e.target.value)}
            inputMode="decimal"
            autoComplete="off"
            className="mt-1 mb-2 min-h-14 w-full rounded-control border-2 border-ink bg-paper px-3 text-3xl font-bold"
          />
          <div className="flex flex-wrap gap-2">
            {cashSuggestions(amount).map((a, index) => (
              <button key={a} type="button" className={choice} onClick={() => setCash(String(a / 100))}>
                {index === 0 ? "Exact" : formatMoney(a)}
              </button>
            ))}
          </div>
          <p aria-live="polite" className="mt-3 text-2xl font-bold">
            {cash === "" ? "Enter what the guest gave you" : received === null ? "Enter a number, such as 500" : enough ? `Change to give: ${formatMoney(received - amount)}` : `${formatMoney(amount - received)} short`}
          </p>
        </div>
      )}
      <Button type="submit" look="primary" size="large" className="w-full" disabled={!ready}>
        Record {formatMoney(amount)} by {method === "upi" ? "UPI" : method}
      </Button>
      <p className="mt-2 text-lg">This only records the payment. No money moves through this app.</p>
    </form>
  );
}
