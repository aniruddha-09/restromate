# Restromate: data model and rules

Direction chosen: the rail. All seven stages are built. Accounts, shared orders, manager setup and takeaway were added on Supabase after that.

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
  gst?: number;               // hundredths of a percent, missing on orders from before settings
  payments: Payment[];
  createdAt: Time;
  billRequestedAt: Time | null;
  // tables: their numbers when it closed, so renumbering never alters an old receipt
  closed: { reason: "paid" | "cancelled"; at: Time; tables?: string } | null;
}

type Order = OrderBase & (
  | { type: "dine-in"; tableIds: Id[]; guests: number }
  | { type: "takeaway"; customer: string; phone: string; pickupAt: Time | null }
  | { type: "online"; customer: string; phone: string; fulfilment: "pickup" | "delivery"; acceptance: Acceptance }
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

## Takeaway

- Waiters, cashiers and managers can take an order. A name is needed; a phone number and pickup time are optional.
- It can be paid at any time after it is sent. It closes once it is both paid and picked up, so an unpaid pickup stays on the list.
- It is handed over whole, once every dish is ready.
- It can be cancelled at any stage until money is taken, for a customer who never comes.
- The database lets a cashier change food on takeaway and online orders only.

## Online orders

- Each restaurant has a public link, separate from its staff code. A manager turns ordering on and off.
- Customers need no account. They choose dishes, leave a name and phone number, and pay at pickup.
- The database writes the order from the menu. It refuses it if a dish sold out or a price changed since the customer looked.
- The order's id is made on the customer's device. Sending it again orders nothing twice, and only someone who holds it can follow the order.
- One phone number can have 3 orders waiting for an answer, and a restaurant 20.
- A new online order waits above the board and the takeaway list. Its items stay unsent, so the kitchen sees nothing until it is accepted.
- Every device that can answer rings on arrival and every 20 seconds until nothing is waiting. Each device can turn this off. While the browser blocks sound, the page says so.
- Accepting sets a prep time and starts the kitchen timer. An order with a sold-out dish cannot be accepted.
- Rejecting needs a reason, which the customer sees. Both can be undone.
- Once accepted, it is handled on the takeaway screen like any other pickup.

## Setup

- Only managers can change dishes, prices, tables, the floor layout and the restaurant name.
- Food keeps the name and price it was ordered at. More of the same dish after a price change is a separate line at the new price.
- A dish that leaves the menu cannot be sent to the kitchen. Food already sent carries on as normal.
- A table in use cannot be removed or renumbered. Closed orders remember their table numbers.
- The floor is three places wide, and a long table takes two. A table moved onto another swaps with it. The database refuses two tables with the same number or place.
- Dragging is a shortcut. Every table also has a Move button.
- The GST rate can be 0% to 40%, in steps of 0.5%. The late time must be longer than the warning time.

## Live sync

- Each dish, table and order is one row in Supabase, holding the JSON described above. Every save raises the restaurant's revision and stamps it on the rows it wrote.
- A device shows a change at once, then sends it with the version it was based on. If that is out of date, the server refuses it, and the device loads the newer rows and runs the same action again. If a rule now stops it, the person is told.
- Every save has its own id, so a retry after a lost answer changes nothing.
- Devices hear about changes from Supabase Realtime, and also check from time to time in case a message is lost.
- Undo reverses only what that device changed, and refuses if someone has changed the same order since. An action that closes a paid order cannot be undone.
- The database also checks roles: the kitchen can change only cooking status and sold-out dishes, waiters cannot touch money, cashiers cannot touch the food at a table, and nobody can change a paid order or remove a payment.

## Money rules

- Discount, tip and split lock as soon as the first payment is taken. Payments cannot be undone.
- A split is saved with the order, so a part-paid table survives a refresh. Changing the food clears it.
- A tip is never taxed. A discount cannot be more than the food.
- Each tax is rounded once per bill to the nearest paisa.
- An order keeps the GST rate it was started with. A new rate applies to orders started after it, so open bills and old receipts never change. The database refuses any other rate.
- Equal split: leftover paise go one each to the first payers. ₹100 split three ways is ₹33.34, ₹33.33, ₹33.33.
- Split by item: discount and tax are shared in proportion, with leftover paise given to the largest remainders, so the parts always equal the total.

## Folders

```
src/
  app/
    (staff)/                   groups every page below that needs a login
    menu/[code]/               the customer menu, and [order]/page.tsx to follow an order
    orders/page.tsx            manager board and online orders
    tables/page.tsx            waiter floor plan
    tables/[id]/order/page.tsx take an order
    kitchen/page.tsx
    billing/[[...order]]/page.tsx  one bill, or the list
    takeaway/page.tsx          the list, and [id]/page.tsx for one order
    setup/                     menu, tables and restaurant name
  features/                    screen-specific components
    orders/  tables/  kitchen/  billing/  account/  setup/  takeaway/  online/
    ordering/                  the menu and order ticket, shared by tables and takeaway
  components/                  shared: Ticket, Button, StatusLabel, Dialog
  domain/                      plain TypeScript with unit tests, no React
    types.ts  actions.ts  status.ts  billing.ts  kitchen.ts  board.ts  setup.ts  settings.ts  takeaway.ts  cart.ts  undo.ts
  data/
    repository.ts              the interface the store depends on
    shared-repository.ts       Supabase, with live updates
    accounts.ts                sign-in, roles and staff
    ordering.ts                what customers can do without signing in
    starter.ts                 the first menu and tables
  store/                       Zustand store and undo history
supabase/
  migrations/                  the database, applied in order
```

Screens use the store, and the store uses `repository.ts`.

## Accounts and roles

- One person belongs to one restaurant. Opening a restaurant makes you its manager.
- Joining needs the restaurant code and then a manager's approval, which sets the role. The code alone opens nothing.
- A restaurant always keeps at least one manager. A manager can replace the code at any time.
- Removing someone or changing their role reaches their device within a minute.
- A forgotten password is replaced through an emailed link. The page never says whether an email has an account. The link asks for a new password before it opens anything, works once, and signs out that account's other devices within an hour.
- The rules are database functions in `supabase/migrations`. The browser has no direct access to the tables.

## Motion

- Motion shows a change of place or state: tickets slide onto the kitchen rail, glide between board columns, and a paid receipt feeds out.
- A ticket dropped by hand stays where it was put and does not animate again.
- With reduced motion turned on, everything moves at once.

## Known limits

The database checks who may change what, and the app checks the finer rules, such as which status comes next or whether a payment matches the bill. Someone with a login and technical skill could skip those finer checks within their own role.
