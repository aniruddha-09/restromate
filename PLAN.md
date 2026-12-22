# Restromate: data model and rules

Direction chosen: the rail. All seven stages are built.

## Main idea

An **order** belongs to a table or a customer. Each time a waiter sends items, they go to the kitchen as a **round**. Adding two naan later creates round 2, so the kitchen never sees round 1 again.

Status is stored on each item. The order's kitchen status is worked out from its items, so the two can never disagree.

## Data model

```ts
type Paise = number; // whole paise only: ₹249.50 is 24950
type Id = string;
type Time = number;  // epoch milliseconds

interface MenuItem {
  id: Id;
  name: string;
  category: "starters" | "mains" | "breads" | "rice" | "drinks";
  price: Paise;
  veg: boolean;
  soldOut: boolean;
}

interface Table {
  id: Id;
  number: number;
  seats: number;
  shape: "round" | "square" | "long";
  position: { x: number; y: number };
  orderId: Id | null;              // merged tables share one orderId
  reservation: { name: string; guests: number; at: Time } | null;
}

type ItemStatus = "draft" | "new" | "cooking" | "ready" | "served" | "cancelled";

interface OrderItem {
  id: Id;
  menuItemId: Id;
  name: string;                    // copied, so menu edits never alter old bills
  unitPrice: Paise;                // copied for the same reason
  quantity: number;
  note: string;
  status: ItemStatus;
  roundId: Id | null;              // null until sent to the kitchen
}

interface Round {
  id: Id;
  number: number;
  sentAt: Time;                    // the late timer starts here
}

interface OrderBase {
  id: Id;
  number: number;
  items: OrderItem[];
  rounds: Round[];
  discount: Discount | null;
  tip: Paise;
  payments: Payment[];
  createdAt: Time;
  billRequestedAt: Time | null;
  closed: { reason: "paid" | "cancelled"; at: Time } | null;
}

type Order = OrderBase & (
  | { type: "dine-in"; tableIds: Id[]; guests: number }
  | { type: "takeaway"; customer: string }
  | { type: "online"; customer: string; fulfilment: "pickup" | "delivery"; acceptance: Acceptance }
);

type Acceptance =
  | { state: "pending" }
  | { state: "accepted"; prepMinutes: number }
  | { state: "rejected"; reason: string };

type Discount =
  | { kind: "percent"; basisPoints: number } // 10% is 1000
  | { kind: "amount"; amount: Paise };

interface Payment {
  id: Id;
  method: "cash" | "card" | "upi";
  amount: Paise;
  cashReceived: Paise | null;      // change due is cashReceived - amount
  paidAt: Time;
}
```

## Worked out, never stored

| Value | Rule |
|---|---|
| Kitchen status | Any item cooking: Cooking. All new: New. A mix of new and finished: Cooking. All ready or served: Ready. All served: Served. Drafts and cancelled items are ignored. |
| Table state | No order: Free or Reserved. No round sent: Ordering. Food outstanding: Waiting. All served: Eating. Bill requested: Needs bill. |
| Late | Oldest round with unfinished items: warning at 10 minutes, late at 20. |
| Bill | Subtotal, minus discount, plus 2.5% CGST and 2.5% SGST, plus tip. |

**Waiting** is an addition to the original five table states. Without it, a table still waiting for food would be labelled "Eating".

## Allowed status changes

```
draft -> new -> cooking -> ready -> served
new or cooking -> cancelled
```

Undo restores the previous saved state; it is not a backward status change. An order closes as paid only when its payments cover the total and all its food is served, so a prepaid takeaway stays in the kitchen until pickup. A dine-in table can pay only after its food is served. Items are locked once any payment is taken. A closed order cannot be edited, and closing it frees all its tables.

## Tables

- Moving takes the order to a free table. Joining a free table adds its seats; joining a busy one combines both orders into one bill.
- Orders with a payment or a discount cannot be combined. Reserved tables cannot be moved to or joined.
- The bill can be requested only once all food is served, so "Needs bill" never hides a late table.
- The floor plan also shows "Food ready" and "Late", worked out from the items.
- Dragging tables is a shortcut. The same actions are buttons on the order screen.

## Kitchen

- Each round hangs on the rail as its own ticket, oldest first, until all its food is ready.
- Food must be started before it can be marked ready, one dish at a time or the whole ticket.
- "Cook together" adds up any dish needed two or more times across tickets.
- Online orders reach the kitchen only after they are accepted.

## Order board

- An order moves one column at a time, by button or by dragging. Skipping and going back are refused; undo covers mistakes.
- If a table orders more, the extra dishes must be started before the order can be marked ready.
- An order reaches Paid only when its bill is settled.
- The Paid column shows the ten most recent orders. Cancelled and rejected orders are listed below the board with their reason.

## Online orders

- A new online order waits above the board. Its items stay unsent, so the kitchen sees nothing until it is accepted.
- Accepting sets a prep time and starts the kitchen timer. An order with a sold-out dish cannot be accepted.
- Rejecting needs a reason. Both can be undone.

## Live sync

Every save tells the other tabs, which then load the saved data again. A tab also checks when it comes back into view. Undo reverses only what that tab changed, and refuses if someone has changed the same order since.

## Money rules

- Discount, tip and split lock as soon as the first payment is taken. Payments cannot be undone.
- A split is saved with the order, so a part-paid table survives a refresh. Changing the food clears it.
- A tip is never taxed. A discount cannot be more than the food.
- Each tax is rounded once per bill to the nearest paisa.
- Equal split: leftover paise go one each to the first payers. ₹100 split three ways is ₹33.34, ₹33.33, ₹33.33.
- Split by item: discount and tax are shared in proportion, with leftover paise given to the largest remainders, so the parts always equal the total.

## Folders

```
src/
  app/
    orders/page.tsx            manager board and online orders
    tables/page.tsx            waiter floor plan
    tables/[id]/order/page.tsx take an order
    kitchen/page.tsx
    billing/[[...order]]/page.tsx  one bill, or the list
  features/                    screen-specific components
    orders/  tables/  kitchen/  billing/
  components/                  shared: Ticket, Button, StatusLabel, Dialog
  domain/                      plain TypeScript with unit tests, no React
    types.ts  actions.ts  status.ts  billing.ts  kitchen.ts  board.ts  undo.ts
  data/
    repository.ts              the interface screens depend on
    local-repository.ts        localStorage and BroadcastChannel
    seed.ts
  store/                       Zustand store and undo history
  config.ts                    late times and tax rates
```

Screens use the store, and the store uses `repository.ts`. Moving to Supabase later means adding one new repository file.

## Accounts and roles

- One person belongs to one restaurant. Opening a restaurant makes you its manager.
- Joining needs the restaurant code and then a manager's approval, which sets the role. The code alone opens nothing.
- A restaurant always keeps at least one manager. A manager can replace the code at any time.
- Removing someone or changing their role reaches their device within a minute.
- The rules are database functions in `supabase/migrations`. The browser has no direct access to the tables.

## Motion

- Motion shows a change of place or state: tickets slide onto the kitchen rail, glide between board columns, and a paid receipt feeds out.
- A ticket dropped by hand stays where it was put and does not animate again.
- With reduced motion turned on, everything moves at once.

## Known limit of version one

If two tabs change the same order at the same instant, the last write wins. Supabase would handle this properly later.
