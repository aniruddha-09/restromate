"use client";

import { useId, useState } from "react";
import { Icon } from "@/components/icon";
import { ScreenState } from "@/components/screen-state";
import { VegMark } from "@/components/veg-mark";
import { addItem } from "@/domain/actions";
import { categoryNames } from "@/domain/describe";
import { formatMoney } from "@/domain/money";
import { categories, type Category, type MenuItem, type Order } from "@/domain/types";
import { useApp } from "@/store/provider";
import type { DishChoice } from "./dish-dialog";

export function MenuPicker({
  menu,
  order,
  onChoose,
}: {
  menu: MenuItem[];
  order: Order;
  onChoose: (choice: DishChoice) => void;
}) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<Category | "all">("all");
  const [vegOnly, setVegOnly] = useState(false);
  const searchId = useId();

  const words = search.trim().toLowerCase();
  const matches = menu.filter(
    (dish) =>
      (!vegOnly || dish.veg) &&
      // A search looks through the whole menu, whichever category is open.
      (words ? dish.name.toLowerCase().includes(words) : category === "all" || dish.category === category),
  );
  const groups = categories
    .map((c) => ({ category: c, dishes: matches.filter((d) => d.category === c) }))
    .filter((g) => g.dishes.length > 0);

  const chip = "min-h-11 shrink-0 rounded-control border-2 border-ink px-3.5 font-bold aria-pressed:bg-ink aria-pressed:text-paper";
  return (
    <>
      <div className="flex flex-col gap-3 px-4 pt-4 lg:px-0">
        <div className="relative">
          <label htmlFor={searchId} className="sr-only">Search the menu</label>
          <Icon name="search" className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2" />
          <input
            id={searchId}
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search dishes"
            autoComplete="off"
            className="min-h-13 w-full rounded-control border-2 border-ink bg-paper pr-3 pl-11 text-2xl placeholder:text-ink-soft"
          />
        </div>
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 py-1 lg:mx-0 lg:flex-wrap lg:px-0">
          <button type="button" aria-pressed={vegOnly} onClick={() => setVegOnly(!vegOnly)} className={`flex items-center gap-2 ${chip}`}>
            <span aria-hidden="true"><VegMark veg /></span> Veg only
          </button>
          {(["all", ...categories] as const).map((c) => (
            <button key={c} type="button" aria-pressed={category === c && !words} onClick={() => { setCategory(c); setSearch(""); }} className={chip}>
              {c === "all" ? "All" : categoryNames[c]}
            </button>
          ))}
        </div>
      </div>
      {groups.length === 0 && (
        <div className="pt-6">
          <ScreenState
            title={menu.length === 0 ? "The menu is empty" : "No dish found"}
            text={menu.length === 0 ? "A manager can add dishes in Setup." : vegOnly ? "Nothing veg matches. Try another spelling, or turn off veg only." : "Try another spelling or fewer letters."}
          />
        </div>
      )}
      <div className="flex flex-col gap-5 px-4 pt-4 lg:px-0">
        {groups.map((group) => (
          <section key={group.category}>
            <h2 className="mb-2 text-2xl font-bold">{categoryNames[group.category]}</h2>
            <ul className="grid bg-paper px-4 md:grid-cols-2 md:gap-x-8">
              {group.dishes.map((dish) => (
                <DishRow key={dish.id} dish={dish} order={order} onChoose={onChoose} />
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}

function DishRow({ dish, order, onChoose }: { dish: MenuItem; order: Order; onChoose: (choice: DishChoice) => void }) {
  const run = useApp((s) => s.run);
  const added = order.items
    .filter((i) => i.status === "draft" && i.menuItemId === dish.id)
    .reduce((sum, i) => sum + i.quantity, 0);
  return (
    <li className="flex items-center gap-3 border-b border-dashed border-perforation">
      <button
        type="button"
        disabled={dish.soldOut}
        onClick={() => onChoose({ dish })}
        className="flex min-h-16 min-w-0 flex-1 items-center gap-3 text-left"
      >
        <VegMark veg={dish.veg} />
        <span className="min-w-0">
          <span className={`block text-2xl leading-tight font-semibold ${dish.soldOut ? "text-ink-soft line-through" : ""}`}>{dish.name}</span>
          <span>{formatMoney(dish.price)}</span>
          <span className="sr-only">{dish.soldOut ? ", sold out" : ", choose quantity and note"}</span>
        </span>
      </button>
      {dish.soldOut ? (
        <span className="font-bold text-tomato">Sold out</span>
      ) : (
        <button
          type="button"
          aria-label={`Add ${dish.name}${added ? `, ${added} added` : ""}`}
          onClick={() => run("Added", (d, ctx) => addItem(d, { orderId: order.id, menuItemId: dish.id, quantity: 1 }, ctx), { quiet: true })}
          className={`flex h-12 min-w-12 items-center justify-center gap-1 rounded-control border-2 border-ink px-2 text-2xl font-bold ${added ? "bg-ink text-paper" : ""}`}
        >
          <Icon name="plus" />
          {added > 0 && added}
        </button>
      )}
    </li>
  );
}
