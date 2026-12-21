import "server-only";

import { cookies } from "next/headers";
import { z } from "zod";

import { VISITOR_COOKIE } from "@/proxy";

// Undefined without the cookie, or when its value isn't an id the proxy could have set.
export async function visitorId(): Promise<string | undefined> {
  const value = (await cookies()).get(VISITOR_COOKIE)?.value;
  return z.uuid().safeParse(value).data;
}

// What a route answers, with a 400, to a caller without a visitor cookie.
export const NO_VISITOR = "A visitor cookie is required";

// What an action returns to a caller without a visitor cookie.
export const NO_SESSION =
  "Your session is missing. Reload the page and try again.";
