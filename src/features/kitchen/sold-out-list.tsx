"use client";

import { useId, useState } from "react";
import { Icon } from "@/components/icon";
import { Switch } from "@/components/switch";
import { VegMark } from "@/components/veg-mark";
import { setSoldOut } from "@/domain/actions";
import type { MenuItem } from "@/domain/types";
import { useApp } from "@/store/provider";

export function SoldOutList({ menu }: { menu: MenuItem[] }) {
  const run = useApp((s) => s.run);
  const [search, setSearch] = useState("");
  const searchId = useId();
  const words = search.trim().toLowerCase();
  const dishes = menu.filter((d) => d.name.toLowerCase().includes(words));

  return (
    <>
      <div className="relative mb-3">
        <label htmlFor={searchId} className="sr-only">Find a dish</label>
        <Icon name="search" className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2" />
        <input
          id={searchId}
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Find a dish"
          autoComplete="off"
          className="min-h-13 w-full rounded-control border-2 border-ink bg-paper pr-3 pl-11 text-2xl placeholder:text-ink-soft"
        />
      </div>
      {dishes.length === 0 && <p className="py-4 text-2xl">No dish matches that name.</p>}
      <ul className="grid gap-x-8 sm:grid-cols-2">
        {dishes.map((dish) => (
          <li key={dish.id} className="flex min-h-14 items-center gap-2.5 border-b border-dashed border-perforation">
            <VegMark veg={dish.veg} />
            <span className="flex-1 text-2xl leading-tight font-semibold">
              {dish.name}
              {dish.soldOut && <span className="block text-lg font-bold text-tomato">Sold out</span>}
            </span>
            <Switch
              label={`${dish.name} sold out`}
              checked={dish.soldOut}
              onChange={(soldOut) =>
                run(
                  soldOut ? `${dish.name} is sold out` : `${dish.name} is back on the menu`,
                  (db) => setSoldOut(db, dish.id, soldOut),
                  { undoable: true },
                )
              }
            />
          </li>
        ))}
      </ul>
    </>
  );
}
