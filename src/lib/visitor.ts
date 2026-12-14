import "server-only";

import { cookies } from "next/headers";
import { z } from "zod";

import { VISITOR_COOKIE } from "@/proxy";

// Undefined without the cookie, or when its value isn't an id the proxy could have set.
export async function visitorId(): Promise<string | undefined> {
  const value = (await cookies()).get(VISITOR_COOKIE)?.value;
  return z.uuid().safeParse(value).data;
}
