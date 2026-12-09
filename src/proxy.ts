import { NextResponse, type NextRequest } from "next/server";

export const VISITOR_COOKIE = "visitor";

// One year: the id lasts until the visitor clears their cookies or it expires.
const VISITOR_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

// Gives every visitor without one a random id, used as the analytics distinct id.
export function proxy(request: NextRequest) {
  if (request.cookies.has(VISITOR_COOKIE)) return NextResponse.next();

  const id = crypto.randomUUID();
  // Also on the forwarded request, so the first page already sees the id.
  request.cookies.set(VISITOR_COOKIE, id);
  const response = NextResponse.next({
    request: { headers: request.headers },
  });
  response.cookies.set(VISITOR_COOKIE, id, {
    httpOnly: true,
    sameSite: "lax",
    secure: request.nextUrl.protocol === "https:",
    maxAge: VISITOR_COOKIE_MAX_AGE,
  });
  return response;
}

export const config = {
  // API routes, Next.js assets and the favicon aren't page views.
  matcher: ["/((?!api|_next|favicon.ico).*)"],
};
