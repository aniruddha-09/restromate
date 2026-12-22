# Restromate

A restaurant order system with one screen for each job. A waiter sends an order, it slides onto the kitchen rail, the manager follows it on a board, and the cashier splits the bill and prints the receipt. Every device stays in step.

![Manager's board with orders in five columns](docs/orders.jpg)

| Kitchen | Cashier |
|---|---|
| ![Kitchen tickets hanging from a steel rail](docs/kitchen.jpg) | ![An itemised bill split equally between five people](docs/billing.jpg) |

| Waiter, tables | Waiter, menu |
|---|---|
| ![Floor plan on a phone](docs/tables.jpg) | ![Menu on a phone](docs/menu.jpg) |

Customers order online for pickup, and watch their order until it is ready:

![Customer menu, and an order that is ready to pick up, on a phone](docs/online.jpg)

## Run it

```bash
npm install
```

```bash
npm run dev
```

Open http://localhost:3000 after connecting a database.

## Connect the database

1. Create a project at [supabase.com](https://supabase.com).
2. In its SQL editor, run each file in `supabase/migrations`, in order.
3. In its sign-in settings, turn off "Confirm email". Supabase's built-in email only reaches your own team. Turn it back on once you add your own email service.
4. Copy `.env.example` to `.env.local` and fill in the project URL and publishable key. On a host such as Vercel, add the same two as environment variables, then deploy again.

5. In Supabase, under **Authentication > URL Configuration**, set the Site URL to your site's address. Password links open there.
6. Under **Authentication > Emails > SMTP Settings**, connect an email service. Until then, password emails only reach people in your Supabase organization, two an hour.

The first person opens a restaurant and becomes its manager. Staff create their own accounts, enter the restaurant code, and wait for a manager to approve them and choose their role.

| Role | Screens |
|---|---|
| Waiter | Tables and takeaway |
| Kitchen | Kitchen |
| Cashier | Billing and takeaway, with online orders |
| Manager | Every screen, staff and setup |

A new restaurant starts with 30 dishes and 12 tables, so you can take an order straight away. Change them under **Setup**.

## Take online orders

Under **Setup**, then **Restaurant**, choose **Start taking orders** and share the link. New orders wait on the Orders and Takeaway screens until someone answers them. Every manager, cashier and waiter device rings until then. Turn the sound off for one device by tapping your name at the top.

## Try this

1. Sign in on two devices, or in two browsers, and open **Kitchen** on one and **Tables** on the other.
2. On Tables, tap a free table, seat guests, add dishes and send the order. It slides onto the kitchen rail.
3. In the kitchen, start it and mark it ready. The table changes to "Food ready".
4. Serve the food, ask for the bill, then open **Billing**.
5. Split the bill, take cash and print the receipt. The table is free again.

## What it does

- **Waiter:** floor plan with live table states, menu search, notes, and moving or joining tables.
- **Kitchen:** large tickets, late warnings at 10 and 20 minutes, a "Cook together" count of repeated dishes, and sold-out switches.
- **Manager:** a five-column board with search and filters.
- **Takeaway:** orders at the counter or by phone, with a pickup time, paid before or after the food is made.
- **Online ordering:** a public menu link where customers order for pickup without an account, then watch their order until it is ready. Staff accept each one with a time, or reject it with a reason.
- **Setup:** dishes, prices, tables, floor layout and the restaurant name. Changes reach every device, and never alter food already ordered.
- **Cashier:** discount, GST, tip, equal or by-item splits, cash with change, card or UPI, and an 80 mm receipt.

## How it is built

Next.js, React, TypeScript, Supabase, Tailwind CSS, Motion, dnd-kit and Zustand.

- **Rules are plain functions.** `src/domain` has no React in it, so every rule is unit tested on its own.
- **Money is whole paise.** Splits hand out the leftover paise, so the shares always equal the total.
- **Order status is worked out, not stored.** It comes from the dishes, so an order and its dishes cannot disagree.
- **Undo is per change.** It reverses only what you did, and refuses if someone has changed the same order since.
- **Access is decided in the database.** The browser can only call a few checked functions, so changing the address or the code in a browser gives nobody a new role. The tests run those rules in a real Postgres.
- **Changes show at once and are checked by the server.** Each order has a version. If two people change it together, the second change runs again on the newer order, or its owner is told why it cannot.
- **Customers are never trusted with a price.** Their order names only dishes and amounts. The database looks up the prices and refuses the order if they have changed.
- **A payment is never saved twice.** Every save has its own number, so sending it again after a lost connection does nothing.

See [PLAN.md](PLAN.md) for the data model and every rule.

## Accessibility

Everything works from the keyboard, and each drag has a button that does the same job. Status always has a word and an icon as well as a colour. Reduced motion and high contrast settings are respected.

## Limits

- Tax rates and late times are set in `src/config.ts`, not in the app.
- The late timers use each device's own clock.
- Changes made without a connection wait in the open page, so closing it loses them.
- Payments are recorded only. No money moves, and there are no refunds.
- Takeaway and online orders are for pickup only. There is no delivery, and customers pay when they collect.
- Customers are not asked to prove their phone number. To limit pranks, one number can have 3 orders waiting for an answer, and a restaurant 20.
- The bell for online orders needs the page open, and one tap after each refresh, because browsers keep new pages silent. A locked phone does not ring.
- Customers get no text or email. They follow their order on its page.
- Customer names and phone numbers stay in the database with their orders. Nothing deletes them automatically.

## Commands

| Command | What it does |
|---|---|
| `npm test` | Unit tests for the rules, saving and undo |
| `npm run typecheck` | Type checking |
| `npm run lint` | Linting |
| `npm run build` | Production build |
