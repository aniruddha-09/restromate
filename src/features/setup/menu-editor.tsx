"use client";

import { useId, useState } from "react";
import { Button } from "@/components/button";
import { Choice } from "@/components/choice";
import { Dialog } from "@/components/dialog";
import { Field, Form } from "@/components/form";
import { Icon } from "@/components/icon";
import { ScreenState } from "@/components/screen-state";
import { VegMark } from "@/components/veg-mark";
import { RuleError } from "@/domain/actions";
import { categoryNames, countOf } from "@/domain/describe";
import { formatMoney, parseMoney } from "@/domain/money";
import { removeDish, saveDish } from "@/domain/setup";
import { categories, type Category, type MenuItem } from "@/domain/types";
import { useApp } from "@/store/provider";
import { focusSoon } from "./focus";
import { useCheckedRun } from "@/store/use-checked-run";

const ADD = "add-dish";

export function MenuEditor({ menu }: { menu: MenuItem[] }) {
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<{ dish?: MenuItem; category: Category } | null>(null);
  const searchId = useId();
  const words = search.trim().toLowerCase();
  const matches = menu.filter((d) => d.name.toLowerCase().includes(words));
  const groups = categories
    .map((category) => ({ category, dishes: matches.filter((d) => d.category === category) }))
    .filter((g) => g.dishes.length > 0);

  return (
    <>
      <div className="mb-6 flex flex-wrap gap-3">
        <div className="relative min-w-52 flex-1">
          <label htmlFor={searchId} className="sr-only">Find a dish</label>
          <Icon name="search" className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2" />
          <input
            id={searchId}
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={`Find a dish in ${menu.length}`}
            autoComplete="off"
            className="min-h-14 w-full rounded-control border-2 border-ink bg-paper pr-3 pl-11 text-2xl placeholder:text-ink-soft"
          />
        </div>
        <Button id={ADD} look="primary" size="large" className="max-sm:w-full" onClick={() => setEditing({ category: "starters" })}>
          <Icon name="plus" />
          Add a dish
        </Button>
      </div>
      {groups.length === 0 && (
        <ScreenState
          title={menu.length === 0 ? "The menu is empty" : "No dish found"}
          text={menu.length === 0 ? "Add your first dish so waiters can take orders." : "Try another spelling or fewer letters."}
        />
      )}
      <div className="flex flex-col gap-6">
        {groups.map(({ category, dishes }) => (
          <section key={category}>
            <h2 className="mb-2 flex items-baseline gap-3 text-3xl font-bold">
              {categoryNames[category]}
              <span className="text-xl font-medium">{countOf(dishes.length, "dish", "dishes")}</span>
            </h2>
            <ul className="grid bg-paper px-4 shadow-ticket md:grid-cols-2 md:gap-x-8">
              {dishes.map((dish) => (
                <li key={dish.id} className="flex min-h-16 items-center gap-3 border-b border-dashed border-perforation py-2">
                  <VegMark veg={dish.veg} />
                  <span className="min-w-0 flex-1 text-2xl leading-tight font-semibold [overflow-wrap:anywhere]">
                    {dish.name}
                    {dish.soldOut && <span className="block text-lg font-bold text-tomato">Sold out</span>}
                  </span>
                  <span className="text-2xl font-semibold">{formatMoney(dish.price)}</span>
                  <Button id={`dish-${dish.id}`} aria-label={`Edit ${dish.name}`} onClick={() => setEditing({ dish, category })}>
                    Edit
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      {editing && <DishForm {...editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function DishForm({ dish, category: first, onClose }: { dish?: MenuItem; category: Category; onClose: () => void }) {
  const run = useApp((s) => s.run);
  const checkedRun = useCheckedRun();
  const [category, setCategory] = useState(first);
  const [veg, setVeg] = useState(dish?.veg ?? true);
  const [removing, setRemoving] = useState(false);

  if (dish && removing) {
    return (
      <Dialog title={`Remove ${dish.name}?`} onClose={onClose}>
        <p className="mb-5">Waiters can no longer order it. Food already sent to the kitchen and old bills stay as they are.</p>
        <div className="grid grid-cols-2 gap-3">
          <Button size="large" onClick={() => setRemoving(false)}>Go back</Button>
          <Button
            look="danger"
            size="large"
            onClick={() => {
              run(`${dish.name} removed from the menu`, (db) => removeDish(db, dish.id), { undoable: true });
              onClose();
              focusSoon(ADD);
            }}
          >
            Remove
          </Button>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog title={dish ? `Edit ${dish.name}` : "Add a dish"} onClose={onClose}>
      <Form
        submit={dish ? "Save dish" : "Add to menu"}
        onSubmit={async (values) => {
          const price = parseMoney(values.price);
          if (price === null) throw new RuleError("Enter the price in rupees, such as 240 or 249.50.");
          const name = values.name.trim();
          checkedRun(dish ? `${name} saved` : `${name} added to the menu`, (db, ctx) =>
            saveDish(db, { id: dish?.id, name, category, price, veg }, ctx),
          );
          onClose();
        }}
      >
        <Field label="Name" name="name" defaultValue={dish?.name} maxLength={60} autoComplete="off" autoFocus={!dish} />
        <Field
          label="Price in rupees, before tax"
          name="price"
          inputMode="decimal"
          defaultValue={dish && String(dish.price / 100)}
          autoComplete="off"
          hint={dish && "Food already ordered keeps its old price."}
        />
        <Choice
          legend="Where on the menu"
          name="category"
          value={category}
          onChange={setCategory}
          options={categories.map((c) => ({ value: c, label: categoryNames[c] }))}
        />
        <Choice
          legend="Veg or non-veg"
          name="veg"
          value={veg ? "yes" : "no"}
          onChange={(value) => setVeg(value === "yes")}
          options={[
            { value: "yes", label: <><span aria-hidden="true"><VegMark veg /></span>Veg</> },
            { value: "no", label: <><span aria-hidden="true"><VegMark veg={false} /></span>Non-veg</> },
          ]}
        />
      </Form>
      {dish && <Button size="large" className="mt-3 w-full" onClick={() => setRemoving(true)}>Remove from the menu</Button>}
    </Dialog>
  );
}
