import { expect, test } from "vitest";
import { readResetLink } from "./reset-link";

test("a password link is told apart from other addresses", () => {
  expect(readResetLink("#access_token=abc&expires_in=3600&type=recovery")).toEqual({ token: "abc" });
  expect(readResetLink("#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid")).toBe("expired");
  expect(readResetLink("#access_token=abc&type=signup")).toBeNull();
  expect(readResetLink("#type=recovery")).toBeNull();
  expect(readResetLink("#main")).toBeNull();
  expect(readResetLink("")).toBeNull();
});
