# Restromate

A restaurant order system with one screen for each job. A waiter sends an order, it slides onto the kitchen rail, the manager follows it on a board, and the cashier splits the bill and prints the receipt. Every open tab stays in step.

![Manager's board with orders in five columns](docs/orders.jpg)

| Kitchen | Cashier |
|---|---|
| ![Kitchen tickets hanging from a steel rail](docs/kitchen.jpg) | ![An itemised bill split equally between five people](docs/billing.jpg) |

| Waiter, tables | Waiter, menu |
|---|---|
| ![Floor plan on a phone](docs/tables.jpg) | ![Menu on a phone](docs/menu.jpg) |

## Run it

```bash
npm install
```

```bash
npm run dev
```

Open http://localhost:3000. There is no account or server to set up. Data is saved in your browser, and "Reset demo" restores the sample restaurant.

## Try this

1. Open **Kitchen** and **Waiter** in two windows side by side.
2. As the waiter, tap a free table, seat guests, add dishes and send the order. It slides onto the kitchen rail.
3. In the kitchen, start it and mark it ready. The waiter's table changes to "Food ready".
4. Serve the food, ask for the bill, then open **Cashier**.
5. Split the bill, take cash and print the receipt. The table is free again.

## What it does

- **Waiter:** floor plan with live table states, menu search, notes, and moving or joining tables.
- **Kitchen:** large tickets, late warnings at 10 and 20 minutes, a "Cook together" count of repeated dishes, and sold-out switches.
- **Manager:** a five-column board, search and filters, and online orders to accept or reject.
- **Cashier:** discount, GST, tip, equal or by-item splits, cash with change, card or UPI, and an 80 mm receipt.

## How it is built

Next.js, React, TypeScript, Tailwind CSS, Motion, dnd-kit and Zustand.

- **Rules are plain functions.** `src/domain` has no React in it, so every rule is unit tested on its own.
- **Money is whole paise.** Splits hand out the leftover paise, so the shares always equal the total.
- **Order status is worked out, not stored.** It comes from the dishes, so an order and its dishes cannot disagree.
- **Undo is per change.** It reverses only what you did, and refuses if someone has changed the same order since.
- **Storage is one file.** Screens never touch `localStorage`. Adding a server means writing another `src/data/repository.ts` implementation.

See [PLAN.md](PLAN.md) for the data model and every rule.

## Accessibility

Everything works from the keyboard, and each drag has a button that does the same job. Status always has a word and an icon as well as a colour. Reduced motion and high contrast settings are respected.

## Limits

- It is a demo for one browser. Tabs stay in step with each other, but separate devices do not.
- Payments are recorded only. No money moves, and there are no refunds.
- There is no login, and takeaway orders cannot be created by hand yet.
- If two tabs change the same order at the same instant, the last one wins.

## Commands

| Command | What it does |
|---|---|
| `npm test` | Unit tests for the rules, saving and undo |
| `npm run typecheck` | Type checking |
| `npm run lint` | Linting |
| `npm run build` | Production build |
