import { Fragment } from "react";
import { calculateBill } from "@/domain/billing";
import { orderTitle, typeNames } from "@/domain/describe";
import { formatMoney } from "@/domain/money";
import { formatRate } from "@/domain/settings";
import type { Database, Order } from "@/domain/types";
import { useMember } from "@/features/account/account-provider";

const stamp = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" });
export const methodNames = { cash: "Cash", card: "Card", upi: "UPI" };

/** The bill on screen and the paper receipt are the same thing, 72 mm wide in print. */
export function Receipt({ db, order }: { db: Database; order: Order }) {
  const bill = calculateBill(order);
  const { discount } = order;
  const { restaurantName } = useMember();
  return (
    <article className={`${order.closed ? "animate-feed print:animate-none" : ""} bg-paper px-6 pt-7 pb-6 shadow-ticket print:w-[72mm] print:p-0 print:text-[11pt] print:shadow-none`}>
      <header className="border-b-2 border-ink pb-4 text-center">
        <p className="text-[2.75rem] leading-none font-bold [overflow-wrap:anywhere] print:text-[22pt]">{restaurantName}</p>
        <h2 className="mt-3 text-2xl font-bold print:text-[13pt]">
          {order.closed ? "Receipt" : "Bill"} for {orderTitle(order, db.tables).replace("Table", "table")}
        </h2>
        <p>{typeNames[order.type]}, order {order.number}</p>
        <p>{stamp.format(order.closed?.at ?? order.createdAt)}</p>
      </header>
      <table className="w-full border-b border-dashed border-ink">
        <thead className="sr-only">
          <tr><th>Quantity</th><th>Dish</th><th>Price</th></tr>
        </thead>
        <tbody className="[&_td]:py-1.5 [&_td]:align-top">
          {bill.items.map((item) => (
            <tr key={item.id}>
              <td className="w-7 font-bold">{item.quantity}</td>
              <td className="pr-3 leading-tight font-semibold">
                {item.name}
                {item.quantity > 1 && <span className="block font-medium">{formatMoney(item.unitPrice)} each</span>}
              </td>
              <td className="text-right">{formatMoney(item.unitPrice * item.quantity)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <dl className="py-3">
        <Row label="Subtotal" amount={bill.subtotal} />
        {bill.discount > 0 && (
          <Row label={`Discount${discount?.kind === "percent" ? ` ${formatRate(discount.basisPoints)}` : ""}`} amount={-bill.discount} />
        )}
        {bill.gst > 0 && (
          <>
            <Row label={`CGST ${formatRate(bill.gst / 2)}`} amount={bill.cgst} />
            <Row label={`SGST ${formatRate(bill.gst / 2)}`} amount={bill.sgst} />
          </>
        )}
        {bill.tip > 0 && <Row label="Tip" amount={bill.tip} />}
      </dl>
      <dl className="border-y-2 border-ink py-2 text-[1.75rem] font-bold print:text-[15pt]">
        <Row label="Total" amount={bill.total} />
      </dl>
      {order.payments.length > 0 && (
        <dl className="pt-3">
          {order.payments.map((p) => (
            <Fragment key={p.id}>
              <Row label={`${p.person === undefined ? "Paid" : `Person ${p.person + 1}`}, ${methodNames[p.method]}`} amount={p.amount} />
              {p.cashReceived !== null && p.cashReceived > p.amount && (
                <>
                  <Row label="Cash received" amount={p.cashReceived} />
                  <Row label="Change" amount={p.cashReceived - p.amount} />
                </>
              )}
            </Fragment>
          ))}
          {bill.due > 0 && <Row strong label="Still to pay" amount={bill.due} />}
        </dl>
      )}
      <p className="pt-4 text-center">Thank you, please visit again</p>
    </article>
  );
}

function Row({ label, amount, strong = false }: { label: string; amount: number; strong?: boolean }) {
  return (
    <div className={`flex justify-between gap-3 py-0.5 ${strong ? "font-bold" : ""}`}>
      <dt>{label}</dt>
      <dd>{formatMoney(amount)}</dd>
    </div>
  );
}
