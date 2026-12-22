import { RuleError, type Context } from "./actions";
import { tableNumbers } from "./describe";
import type { Database, Id, MenuItem, Table } from "./types";

/** Tables stand on a grid this wide. A long table takes two places side by side. */
export const FLOOR_WIDTH = 3;
const MAX_ROWS = 30;

type Spot = Table["position"];

const rowOf = (db: Database, id: Id): Table => {
  const table = db.tables.find((t) => t.id === id);
  if (!table) throw new RuleError("This table no longer exists.");
  return table;
};

export function saveDish(
  db: Database,
  input: { id?: Id } & Pick<MenuItem, "name" | "category" | "price" | "veg">,
  ctx: Context,
): Database {
  const name = input.name.trim().replace(/\s+/g, " ");
  if (name.length < 1 || name.length > 60) throw new RuleError("The name must be 1 to 60 characters.");
  if (!Number.isSafeInteger(input.price) || input.price < 1 || input.price > 10_000_000) {
    throw new RuleError("Enter a price between ₹0.01 and ₹1,00,000.");
  }
  const twin = db.menu.find((m) => m.id !== input.id && m.name.toLowerCase() === name.toLowerCase());
  if (twin) throw new RuleError(`${twin.name} is already on the menu.`);
  const { category, price, veg } = input;
  if (!input.id) {
    return { ...db, menu: [...db.menu, { id: ctx.newId(), name, category, price, veg, soldOut: false }] };
  }
  if (!db.menu.some((m) => m.id === input.id)) throw new RuleError("This dish is no longer on the menu.");
  return { ...db, menu: db.menu.map((m) => (m.id === input.id ? { ...m, name, category, price, veg } : m)) };
}

/** Food already ordered keeps its own name and price, so nothing in the kitchen or on a bill changes. */
export function removeDish(db: Database, id: Id): Database {
  if (!db.menu.some((m) => m.id === id)) throw new RuleError("This dish is no longer on the menu.");
  return { ...db, menu: db.menu.filter((m) => m.id !== id) };
}

const widthOf = (shape: Table["shape"]) => (shape === "long" ? 2 : 1);

/** Whether two tables would stand on the same place. */
function overlap(a: Pick<Table, "shape" | "position">, b: Pick<Table, "shape" | "position">): boolean {
  return (
    a.position.y === b.position.y &&
    a.position.x < b.position.x + widthOf(b.shape) &&
    b.position.x < a.position.x + widthOf(a.shape)
  );
}

function hasRoom(tables: readonly Table[], shape: Table["shape"], { x, y }: Spot): boolean {
  return (
    x >= 0 && y >= 0 && y < MAX_ROWS && x + widthOf(shape) <= FLOOR_WIDTH &&
    !tables.some((t) => overlap(t, { shape, position: { x, y } }))
  );
}

/** Undoing an old change can clash with a newer one, such as a table now standing in the same place. */
export function checkTables(db: Database): void {
  db.tables.forEach((a, index) => {
    for (const b of db.tables.slice(index + 1)) {
      if (a.number === b.number) throw new RuleError(`There is already a table ${a.number}.`);
      if (overlap(a, b)) throw new RuleError(`Tables ${a.number} and ${b.number} would stand in the same place.`);
    }
  });
}

/** Adds a table at a place, or changes one where it stands. */
export function saveTable(
  db: Database,
  input: { id?: Id; position?: Spot } & Pick<Table, "number" | "seats" | "shape">,
  ctx: Context,
): Database {
  const { number, seats, shape } = input;
  const old = input.id ? rowOf(db, input.id) : undefined;
  if (!Number.isInteger(number) || number < 1 || number > 999) {
    throw new RuleError("The table number must be between 1 and 999.");
  }
  if (!Number.isInteger(seats) || seats < 1 || seats > 30) throw new RuleError("A table needs 1 to 30 seats.");
  if (db.tables.some((t) => t !== old && t.number === number)) {
    throw new RuleError(`There is already a table ${number}.`);
  }
  // Tickets on the rail and in the waiter's hands already carry the old number.
  if (old?.orderId && old.number !== number) {
    throw new RuleError(`Table ${old.number} is in use. Change its number once it is free.`);
  }
  const { x, y } = old?.position ?? input.position ?? { x: 0, y: 0 };
  const others = db.tables.filter((t) => t !== old);
  // A long table chosen at the last place in a row can reach back instead.
  const position = [{ x, y }, { x: x - 1, y }].find((spot, i) => (i === 0 || shape === "long") && hasRoom(others, shape, spot));
  if (!position) {
    throw new RuleError(
      shape === "long"
        ? "A long table needs two free places side by side, and there is no room here."
        : "Another table already stands here.",
    );
  }
  if (old) {
    return { ...db, tables: db.tables.map((t) => (t === old ? { ...t, number, seats, shape, position } : t)) };
  }
  const table: Table = { id: ctx.newId(), number, seats, shape, position, orderId: null, reservation: null };
  return { ...db, tables: [...db.tables, table] };
}

/** Moves the furniture, not the guests. Any table in the way takes the old place, or the first free one. */
export function placeTable(db: Database, id: Id, spot: Spot): Database {
  const table = rowOf(db, id);
  const position = { x: Math.min(spot.x, FLOOR_WIDTH - widthOf(table.shape)), y: spot.y };
  if (!hasRoom([], table.shape, position)) throw new RuleError("There is no place there.");
  const moved = { ...table, position };
  const inTheWay = db.tables.filter((t) => t !== table && overlap(t, moved));
  const settled = [...db.tables.filter((t) => t !== table && !inTheWay.includes(t)), moved];

  const everywhere = Array.from({ length: MAX_ROWS * FLOOR_WIDTH }, (_, n) => ({
    x: n % FLOOR_WIDTH,
    y: Math.floor(n / FLOOR_WIDTH),
  }));
  const { x, y } = table.position;
  const places = [{ x, y }, { x: x + 1, y }, { x: x - 1, y }, ...everywhere];
  for (const other of inTheWay) {
    const free = places.find((p) => hasRoom(settled, other.shape, p));
    if (!free) throw new RuleError("There is no free place left for the other table.");
    settled.push({ ...other, position: free });
  }
  const next = new Map(settled.map((t) => [t.id, t]));
  return { ...db, tables: db.tables.map((t) => next.get(t.id)!) };
}

export function removeTable(db: Database, id: Id): Database {
  const table = rowOf(db, id);
  if (table.orderId) {
    const order = db.orders.find((o) => o.id === table.orderId);
    const joined = order?.type === "dine-in" && order.tableIds.length > 1;
    throw new RuleError(
      joined
        ? `Tables ${tableNumbers(order.tableIds, db.tables)} are in use. Remove this one once they are free.`
        : `Table ${table.number} is in use. Remove it once it is free.`,
    );
  }
  return { ...db, tables: db.tables.filter((t) => t !== table) };
}

export const nextTableNumber = (tables: readonly Table[]): number => Math.max(0, ...tables.map((t) => t.number)) + 1;

/** Reading order, so moving through tables by keyboard matches what is on screen. */
export const inFloorOrder = (tables: readonly Table[]): Table[] =>
  tables.toSorted((a, b) => a.position.y - b.position.y || a.position.x - b.position.x);
