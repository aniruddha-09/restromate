export type Role = "manager" | "waiter" | "kitchen" | "cashier";

export const roles: Role[] = ["waiter", "kitchen", "cashier", "manager"];

export const roleNames: Record<Role, string> = {
  manager: "Manager",
  waiter: "Waiter",
  kitchen: "Kitchen",
  cashier: "Cashier",
};

export const roleDetails: Record<Role, string> = {
  waiter: "Tables, takeaway and taking orders",
  kitchen: "Kitchen tickets and sold-out dishes",
  cashier: "Bills, payments and takeaway",
  manager: "Every screen, staff and setup",
};

export interface ScreenLink {
  href: string;
  name: string;
  roles: Role[];
}

/** Every screen, in the order a manager sees them. The first one a role can open is its home. */
export const screens: ScreenLink[] = [
  { href: "/orders", name: "Orders", roles: ["manager"] },
  { href: "/tables", name: "Tables", roles: ["manager", "waiter"] },
  { href: "/kitchen", name: "Kitchen", roles: ["manager", "kitchen"] },
  { href: "/billing", name: "Billing", roles: ["manager", "cashier"] },
  { href: "/takeaway", name: "Takeaway", roles: ["manager", "waiter", "cashier"] },
  { href: "/staff", name: "Staff", roles: ["manager"] },
  { href: "/setup", name: "Setup", roles: ["manager"] },
];

/** Screens where a new online order can be accepted or rejected. */
export const answerScreens = ["/orders", "/takeaway"];

const isWithin = (path: string, href: string) => path === href || path.startsWith(`${href}/`);

export const screensFor = (role: Role): ScreenLink[] => screens.filter((s) => s.roles.includes(role));

export const canAnswerOnline = (role: Role): boolean => screensFor(role).some((s) => answerScreens.includes(s.href));

export const homeOf = (role: Role): string => screensFor(role)[0].href;

/** Where to send someone who opened this address, or null if they may stay. */
export function redirectFor(role: Role, path: string): string | null {
  if (path === "/") return homeOf(role);
  const screen = screens.find((s) => isWithin(path, s.href));
  return screen && !screen.roles.includes(role) ? homeOf(role) : null;
}
