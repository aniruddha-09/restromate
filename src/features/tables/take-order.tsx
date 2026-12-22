"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Screen } from "@/components/screen";
import { ScreenState } from "@/components/screen-state";
import { countOf, orderTitle } from "@/domain/describe";
import { useApp } from "@/store/provider";
import { OrderPad } from "@/features/ordering/order-pad";
import { TableActions } from "./table-actions";

export function TakeOrder() {
  // Read in the browser: waiting for the server would blank the screen between tables.
  const { id: tableId } = useParams<{ id: string }>();
  const db = useApp((s) => s.db);
  const table = db?.tables.find((t) => t.id === tableId);
  const order = db?.orders.find((o) => o.id === table?.orderId);
  const title = order && db ? orderTitle(order, db.tables) : table ? `Table ${table.number}` : "Table";
  const guests = order?.type === "dine-in" ? `, ${countOf(order.guests, "guest")}` : "";

  return (
    <Screen
      title={title}
      subtitle={order && `Order ${order.number}${guests}`}
      back={{ href: "/tables", label: "Back to tables" }}
    >
      {(ready) =>
        order ? (
          <OrderPad key={order.id} db={ready} order={order} title={title} home="/tables">
            <TableActions db={ready} order={order} tableId={tableId} title={title} />
          </OrderPad>
        ) : (
          <ScreenState
            title={table ? `${title} is free` : "No such table"}
            text={table ? "Seat guests from the floor plan to start an order." : "This address does not match any table."}
          >
            <Link href="/tables" className="flex min-h-14 items-center justify-center rounded-control bg-ink text-2xl font-bold text-paper">
              See all tables
            </Link>
          </ScreenState>
        )
      }
    </Screen>
  );
}
