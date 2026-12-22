"use client";

import Link from "next/link";
import { useState } from "react";
import { Field, Form } from "@/components/form";
import { Screen } from "@/components/screen";
import { accounts } from "@/data/accounts";
import { useAccount, useMember } from "@/features/account/account-provider";
import { MenuEditor } from "./menu-editor";
import { OnlineOrdering } from "./online-ordering";
import { SettingsForm } from "./settings-form";
import { TableEditor } from "./table-editor";

const sections = [
  { slug: "menu", href: "/setup", name: "Menu" },
  { slug: "tables", href: "/setup/tables", name: "Tables" },
  { slug: "restaurant", href: "/setup/restaurant", name: "Restaurant" },
] as const;

type Section = (typeof sections)[number]["slug"];

export function SetupScreen({ section: slug }: { section: Section }) {
  const { restaurantName } = useMember();
  return (
    <Screen title="Setup" subtitle={<span className="[overflow-wrap:anywhere]">{restaurantName}</span>}>
      {(db) => (
        <div className="mx-auto max-w-5xl px-4 pt-5 pb-28 sm:px-8">
          <nav aria-label="Setup" className="mb-6 flex gap-2">
            {sections.map((section) => (
              <Link
                key={section.slug}
                href={section.href}
                aria-current={slug === section.slug ? "page" : undefined}
                className="flex min-h-12 items-center rounded-control border-2 border-ink bg-paper px-4 text-xl font-bold aria-[current=page]:bg-ink aria-[current=page]:text-paper"
              >
                {section.name}
              </Link>
            ))}
          </nav>
          {slug === "menu" && <MenuEditor menu={db.menu} />}
          {slug === "tables" && <TableEditor db={db} />}
          {slug === "restaurant" && (
            <div className="grid items-start gap-6 md:grid-cols-2">
              <div className="grid gap-6">
                <RestaurantName />
                <SettingsForm settings={db.settings} />
              </div>
              <OnlineOrdering />
            </div>
          )}
        </div>
      )}
    </Screen>
  );
}

function RestaurantName() {
  const { restaurantName } = useMember();
  const { refresh } = useAccount();
  const [saved, setSaved] = useState(false);
  return (
    <section className="bg-paper p-5 shadow-ticket">
      <h2 className="mb-4 text-3xl font-bold">Restaurant name</h2>
      <Form
        submit="Save name"
        onSubmit={async ({ name }) => {
          setSaved(false);
          await accounts.renameRestaurant(name);
          await refresh();
          setSaved(true);
        }}
      >
        <Field
          key={restaurantName}
          label="Name"
          name="name"
          defaultValue={restaurantName}
          maxLength={60}
          autoComplete="organization"
          hint="Printed at the top of every receipt."
        />
      </Form>
      <p role="status" className="mt-3 font-bold empty:hidden">{saved && "Saved. Other devices show it within a minute."}</p>
    </section>
  );
}
