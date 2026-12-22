"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { Button } from "@/components/button";
import { Icon } from "@/components/icon";
import { Quantity } from "@/components/quantity";
import { ScreenFallback, ScreenState } from "@/components/screen-state";
import { VegMark } from "@/components/veg-mark";
import { ordering, type PublicMenu } from "@/data/ordering";
import { checkCart, MOST_OF_ONE_DISH, priceCart, setQuantity, type CartLine } from "@/domain/cart";
import { categoryNames, countOf } from "@/domain/describe";
import { formatMoney } from "@/domain/money";
import { categories, type MenuItem } from "@/domain/types";
import { newId } from "@/store/new-id";
import { Checkout } from "./checkout";
import { CustomerPage, Unreachable, useFresh } from "./customer-page";
import { loadCart, loadLastOrder, saveCart, saveLastOrder } from "./saved";

const REFRESH = 60_000;

export function CustomerMenu() {
  const { code } = useParams<{ code: string }>();
  const { data, failed, refresh } = useFresh(useCallback(() => ordering.menu(code), [code]), REFRESH);
  if (data) return <Menu key={code} code={code} shop={data} onRefresh={refresh} />;
  if (data === undefined && !failed) return <ScreenFallback label="Loading the menu" />;
  return (
    <CustomerPage title="Order online">
      {data === null ? (
        <ScreenState title="No such restaurant" text="Check the link, or ask the restaurant for a new one." />
      ) : (
        <Unreachable onRetry={() => void refresh()} />
      )}
    </CustomerPage>
  );
}

function Menu({ code, shop, onRefresh }: { code: string; shop: PublicMenu; onRefresh: () => Promise<void> }) {
  const router = useRouter();
  const [cart, setCart] = useState<CartLine[]>(() => loadCart(code));
  const [lastOrder, setLastOrder] = useState(() => loadLastOrder(code));
  // Kept until the order is placed, even if checkout is closed and opened again, so an order
  // whose answer was lost is never placed twice.
  const [orderId, setOrderId] = useState(newId);
  const [vegOnly, setVegOnly] = useState(false);
  const [checkingOut, setCheckingOut] = useState(false);
  const change = (next: CartLine[]) => {
    setCart(next);
    saveCart(code, next);
  };

  const { lines } = checkCart(cart, shop.menu);
  const count = lines.reduce((sum, l) => sum + l.quantity, 0);
  const groups = categories
    .map((category) => ({ category, dishes: shop.menu.filter((d) => d.category === category && (!vegOnly || d.veg)) }))
    .filter((g) => g.dishes.length > 0);

  return (
    <CustomerPage title={shop.name}>
      {lastOrder && (
        <Link href={`/menu/${code}/${lastOrder}`} className="mb-4 flex min-h-14 items-center justify-between gap-3 bg-paper px-4 text-xl font-bold shadow-ticket">
          Follow your last order
          <Icon name="back" className="rotate-180" />
        </Link>
      )}
      {!shop.open && (
        <p className="mb-4 flex items-start gap-2 bg-turmeric px-4 py-3 text-xl font-bold">
          <Icon name="clock" className="mt-0.5" />
          Not taking online orders right now. You can still look at the menu.
        </p>
      )}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xl">Order here, then pay when you pick it up.</p>
        <button
          type="button"
          aria-pressed={vegOnly}
          onClick={() => setVegOnly(!vegOnly)}
          className="flex min-h-11 items-center gap-2 rounded-control border-2 border-ink px-3.5 font-bold aria-pressed:bg-ink aria-pressed:text-paper"
        >
          <span aria-hidden="true"><VegMark veg /></span>
          Veg only
        </button>
      </div>
      {groups.length === 0 && <ScreenState title="Nothing to show" text={vegOnly ? "There are no veg dishes on this menu." : "This restaurant has not added its menu yet."} />}
      <div className="flex flex-col gap-6">
        {groups.map(({ category, dishes }) => (
          <section key={category}>
            <h2 className="mb-2 text-3xl font-bold">{categoryNames[category]}</h2>
            <ul className="grid bg-paper px-4 shadow-ticket md:grid-cols-2 md:gap-x-8">
              {dishes.map((dish) => (
                <Dish
                  key={dish.id}
                  dish={dish}
                  open={shop.open}
                  quantity={lines.find((l) => l.menuItemId === dish.id)?.quantity ?? 0}
                  onChange={(quantity) => change(setQuantity(cart, dish, quantity))}
                />
              ))}
            </ul>
          </section>
        ))}
      </div>
      {shop.open && cart.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-20 bg-steel-deep p-4">
          <Button look="primary" size="large" className="mx-auto flex! w-full max-w-4xl justify-between!" onClick={() => setCheckingOut(true)}>
            <span aria-live="polite">{countOf(count, "item")}, {formatMoney(priceCart(lines, shop.menu).subtotal)}</span>
            <span>Check order</span>
          </Button>
        </div>
      )}
      {checkingOut && (
        <Checkout
          code={code}
          orderId={orderId}
          menu={shop.menu}
          gst={shop.gst}
          cart={cart}
          onChange={change}
          onRefresh={onRefresh}
          onClose={() => setCheckingOut(false)}
          onPlaced={() => {
            // This page stays alive behind the next one, so leave it ready for another order.
            saveLastOrder(code, orderId);
            setLastOrder(orderId);
            setOrderId(newId());
            change([]);
            setCheckingOut(false);
            router.push(`/menu/${code}/${orderId}`);
          }}
        />
      )}
    </CustomerPage>
  );
}

function Dish({ dish, open, quantity, onChange }: { dish: MenuItem; open: boolean; quantity: number; onChange: (quantity: number) => void }) {
  return (
    <li className="flex min-h-18 items-center gap-3 border-b border-dashed border-perforation py-2">
      <VegMark veg={dish.veg} />
      <span className="min-w-0 flex-1">
        <span className={`block text-2xl leading-tight font-semibold [overflow-wrap:anywhere] ${dish.soldOut ? "text-ink-soft line-through" : ""}`}>{dish.name}</span>
        {formatMoney(dish.price)}
      </span>
      {dish.soldOut ? (
        <span className="font-bold text-tomato">Sold out</span>
      ) : !open ? null : quantity > 0 ? (
        <Quantity label={dish.name} value={quantity} min={0} max={MOST_OF_ONE_DISH} onChange={onChange} />
      ) : (
        <Button aria-label={`Add ${dish.name}`} onClick={() => onChange(1)}><Icon name="plus" />Add</Button>
      )}
    </li>
  );
}
