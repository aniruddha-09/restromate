import { expect, test } from "vitest";
import { canAnswerOnline, homeOf, redirectFor, roles, screensFor } from "./access";

test("each role starts on its own screen", () => {
  expect(roles.map(homeOf)).toEqual(["/tables", "/kitchen", "/billing", "/orders"]);
  expect(redirectFor("cashier", "/")).toBe("/billing");
});

test("staff are sent home from screens that are not theirs", () => {
  expect(redirectFor("waiter", "/billing/order-1")).toBe("/tables");
  expect(redirectFor("kitchen", "/tables/table-3/order")).toBe("/kitchen");
  expect(redirectFor("cashier", "/staff")).toBe("/billing");
  expect(redirectFor("waiter", "/setup/tables")).toBe("/tables");
  expect(redirectFor("kitchen", "/takeaway")).toBe("/kitchen");
  expect(redirectFor("cashier", "/takeaway/order-1")).toBeNull();
  expect(redirectFor("waiter", "/tables/table-3/order")).toBeNull();
});

test("everyone but the kitchen can answer online orders", () => {
  expect(roles.filter(canAnswerOnline)).toEqual(["waiter", "cashier", "manager"]);
});

test("a manager can open everything", () => {
  expect(screensFor("manager").every((s) => redirectFor("manager", s.href) === null)).toBe(true);
});

test("unknown addresses stay, so the missing page can be shown", () => {
  expect(redirectFor("waiter", "/billings")).toBeNull();
});
