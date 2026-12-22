"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/button";
import { Icon } from "@/components/icon";
import { freeTable, hasUnservedFood, requestBill } from "@/domain/actions";
import type { Database, Id, Order } from "@/domain/types";
import { useApp } from "@/store/provider";
import { TablePicker } from "./table-picker";

export function TableActions({ db, order, tableId, title }: { db: Database; order: Order; tableId: Id; title: string }) {
  const router = useRouter();
  const run = useApp((s) => s.run);
  const [picking, setPicking] = useState<"move" | "join" | null>(null);
  const live = order.items.filter((i) => i.status !== "draft" && i.status !== "cancelled");
  return (
    <>
      {live.length > 0 && (
        <Button
          className="col-span-2"
          size="large"
          disabled={order.billRequestedAt !== null || hasUnservedFood(order)}
          onClick={() => run(`${title} needs the bill`, (d, ctx) => requestBill(d, order.id, ctx), { undoable: true })}
        >
          <Icon name="receipt" />
          {hasUnservedFood(order) ? "Bill, once all is served" : order.billRequestedAt === null ? "Ask for the bill" : "Bill requested"}
        </Button>
      )}
      <Button onClick={() => setPicking("move")}><Icon name="move" />Move table</Button>
      <Button onClick={() => setPicking("join")}><Icon name="join" />Join table</Button>
      {live.length === 0 && (
        <Button
          className="col-span-2"
          onClick={() => {
            if (run(`${title} is free`, (d, ctx) => freeTable(d, order.id, ctx), { undoable: true })) router.push("/tables");
          }}
        >
          Guests left, free the table
        </Button>
      )}
      {picking && <TablePicker kind={picking} db={db} order={order} tableId={tableId} onClose={() => setPicking(null)} />}
    </>
  );
}
