"use client";

import {
  DndContext, MouseSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent,
} from "@dnd-kit/core";
import { useId, useState } from "react";
import { Button } from "@/components/button";
import { Choice } from "@/components/choice";
import { Dialog } from "@/components/dialog";
import { Field, Form } from "@/components/form";
import { Icon } from "@/components/icon";
import { Quantity } from "@/components/quantity";
import { countOf } from "@/domain/describe";
import { FLOOR_WIDTH, inFloorOrder, nextTableNumber, placeTable, removeTable, saveTable } from "@/domain/setup";
import type { Database, Id, Table } from "@/domain/types";
import { useApp } from "@/store/provider";
import { focusSoon } from "./focus";
import { useCheckedRun } from "@/store/use-checked-run";

type Spot = Table["position"];
const spotId = ({ x, y }: Spot) => `spot-${x}-${y}`;
const tableId = (id: Id) => `setup-${id}`;
const placeName = ({ x, y }: Spot) => `row ${y + 1}, place ${x + 1}`;

export function TableEditor({ db }: { db: Database }) {
  const run = useApp((s) => s.run);
  const [editing, setEditing] = useState<{ table?: Table; position: Spot } | null>(null);
  const [movingId, setMovingId] = useState<Id | null>(null);
  const dndId = useId();
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
  );
  const moving = db.tables.find((t) => t.id === movingId);
  const tables = inFloorOrder(db.tables);
  const taken = new Set(
    tables.flatMap(({ shape, position: { x, y } }) => (shape === "long" ? [spotId({ x, y }), spotId({ x: x + 1, y })] : [spotId({ x, y })])),
  );
  // Always one empty row at the end, to grow into.
  const rows = Math.max(-1, ...tables.map((t) => t.position.y)) + 2;

  function place(table: Table, spot: Spot) {
    setMovingId(null);
    focusSoon(tableId(table.id));
    if (table.position.x === spot.x && table.position.y === spot.y) return;
    run(`Table ${table.number} moved`, (d) => placeTable(d, table.id, spot), { undoable: true });
  }

  function drop({ active, over }: DragEndEvent) {
    const table = db.tables.find((t) => t.id === active.id);
    const spot = over?.data.current?.spot as Spot | undefined;
    if (table && spot) place(table, spot);
  }

  return (
    <div className="mx-auto max-w-2xl">
      <div role="status">
        {moving && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 bg-turmeric px-4 py-3">
            <p className="text-2xl font-bold">Where should table {moving.number} go?</p>
            <Button onClick={() => { setMovingId(null); focusSoon(tableId(moving.id)); }}>Cancel</Button>
          </div>
        )}
      </div>
      <DndContext id={dndId} sensors={sensors} onDragEnd={drop}>
        <ul className="grid grid-cols-3 gap-3 sm:gap-5">
          {Array.from({ length: rows }, (_, y) =>
            Array.from({ length: FLOOR_WIDTH }, (_, x) => {
              const spot = { x, y };
              const table = tables.find((t) => t.position.x === x && t.position.y === y);
              if (!table && taken.has(spotId(spot))) return null;
              return (
                <li
                  key={table?.id ?? spotId(spot)}
                  className={table?.shape === "long" ? "col-span-2" : ""}
                  style={{ gridRow: y + 1, gridColumnStart: x + 1 }}
                >
                  {table ? (
                    <PlacedTable
                      table={table}
                      moving={moving}
                      onSelect={() => (moving ? place(moving, spot) : setEditing({ table, position: spot }))}
                    />
                  ) : (
                    <EmptySpot
                      spot={spot}
                      moving={moving}
                      onSelect={() => (moving ? place(moving, spot) : setEditing({ position: spot }))}
                    />
                  )}
                </li>
              );
            }),
          )}
        </ul>
      </DndContext>
      <p className="mt-5 text-ink-soft">
        Tap a table to change it, or an empty place to add one. Hold and drag a table to move it. Waiters see the same layout.
      </p>
      {editing && (
        <TableForm
          {...editing}
          suggested={nextTableNumber(db.tables)}
          onMove={(id) => {
            setEditing(null);
            setMovingId(id);
            focusSoon(tableId(id));
          }}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

const box = "flex h-[6.375rem] w-full flex-col items-center justify-center gap-px select-none [-webkit-touch-callout:none]";

function PlacedTable({ table, moving, onSelect }: { table: Table; moving?: Table; onSelect: () => void }) {
  const drag = useDraggable({ id: table.id });
  const drop = useDroppable({ id: `on-${table.id}`, data: { spot: table.position } });
  const { transform, isDragging } = drag;
  const isTarget = drop.isOver && !isDragging;
  const isMoving = moving?.id === table.id;
  return (
    <div
      ref={(node) => {
        drag.setNodeRef(node);
        drop.setNodeRef(node);
      }}
      {...drag.listeners}
      style={transform ? { transform: `translate(${transform.x}px, ${transform.y}px)` } : undefined}
      className={`relative ${isDragging ? "z-20 opacity-90" : ""} ${isTarget ? "rounded-table outline-4 outline-offset-4 outline-ink" : ""}`}
    >
      <button
        id={tableId(table.id)}
        type="button"
        onClick={onSelect}
        className={`${box} shadow-table ${isMoving ? "bg-turmeric" : "bg-paper"} ${table.shape === "round" ? "rounded-[50%]" : "rounded-table"}`}
      >
        <span className="text-[2.125rem] leading-[0.95] font-bold">
          <span className="sr-only">{moving && !isMoving ? "Swap with table " : "Table "}</span>
          {table.number}
        </span>
        <span className="text-lg leading-tight">{countOf(table.seats, "seat")}</span>
        {(isMoving || moving || table.orderId) && (
          <span className="text-base leading-tight font-bold">{isMoving ? "Keep here" : moving ? "Swap" : "In use"}</span>
        )}
      </button>
    </div>
  );
}

function EmptySpot({ spot, moving, onSelect }: { spot: Spot; moving?: Table; onSelect: () => void }) {
  const { setNodeRef, isOver } = useDroppable({ id: spotId(spot), data: { spot } });
  return (
    <button
      ref={setNodeRef}
      id={spotId(spot)}
      type="button"
      aria-label={`${moving ? "Move here," : "Add a table at"} ${placeName(spot)}`}
      onClick={onSelect}
      className={`${box} rounded-table border-2 border-dashed font-bold hover:border-ink hover:bg-steel-light ${moving ? "border-ink bg-steel-light" : "border-line"} ${isOver ? "outline-4 outline-offset-4 outline-ink" : ""}`}
    >
      {moving ? "Move here" : <Icon name="plus" className="text-3xl" />}
    </button>
  );
}

const shapes = [
  { value: "square", label: "Square" },
  { value: "round", label: "Round" },
  { value: "long", label: "Long" },
] as const;

function TableForm({
  table,
  position,
  suggested,
  onMove,
  onClose,
}: {
  table?: Table;
  position: Spot;
  suggested: number;
  onMove: (id: Id) => void;
  onClose: () => void;
}) {
  const checkedRun = useCheckedRun();
  const run = useApp((s) => s.run);
  const [seats, setSeats] = useState(table?.seats ?? 4);
  const [shape, setShape] = useState<Table["shape"]>(table?.shape ?? "square");
  const [removing, setRemoving] = useState(false);

  if (table && removing) {
    return (
      <Dialog title={`Remove table ${table.number}?`} onClose={onClose}>
        <p className="mb-5">
          {table.reservation && `It is reserved for ${table.reservation.name}. `}
          Waiters will no longer see it. Old bills keep its number.
        </p>
        <div className="grid grid-cols-2 gap-3">
          <Button size="large" onClick={() => setRemoving(false)}>Go back</Button>
          <Button
            look="danger"
            size="large"
            onClick={() => {
              const removed = run(`Table ${table.number} removed`, (db) => removeTable(db, table.id), { undoable: true });
              onClose();
              focusSoon(removed ? spotId(table.position) : tableId(table.id));
            }}
          >
            Remove
          </Button>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog title={table ? `Table ${table.number}` : "Add a table"} onClose={onClose}>
      <Form
        submit={table ? "Save table" : "Add table"}
        onSubmit={async (values) => {
          const number = Number(values.number);
          checkedRun(table ? `Table ${number} saved` : `Table ${number} added`, (db, ctx) =>
            saveTable(db, { id: table?.id, position, number, seats, shape }, ctx),
          );
          onClose();
        }}
      >
        <Field label="Number" name="number" inputMode="numeric" defaultValue={table?.number ?? suggested} autoComplete="off" />
        <div className="mb-4 flex items-center justify-between gap-4">
          <span className="font-bold">Seats</span>
          <Quantity label="Seats" value={seats} onChange={setSeats} max={30} />
        </div>
        <Choice legend="Shape" name="shape" value={shape} onChange={setShape} options={shapes} />
      </Form>
      {table && (
        <div className="mt-3 grid grid-cols-2 gap-3">
          <Button size="large" onClick={() => onMove(table.id)}><Icon name="move" />Move</Button>
          <Button size="large" disabled={table.orderId !== null} onClick={() => setRemoving(true)}>Remove</Button>
        </div>
      )}
      {table?.orderId && <p className="mt-3">Guests are here now, so its number cannot change and it cannot be removed yet.</p>}
    </Dialog>
  );
}
