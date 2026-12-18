import { NextResponse, type NextRequest } from "next/server";

// Relative, since the public site's build compiles this file with its own `@/`.
import { FORM_OVERHEAD, MAX_DOCUMENT_BYTES } from "./lib/upload-limits";

export const VISITOR_COOKIE = "visitor";

// One year: the id lasts until the visitor clears their cookies or it expires.
const VISITOR_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

// The server-action limit is set for recordings, so a post to the new-request
// page, where documents are filed, is held to the document limit before
// Next.js reads its body. A body without a length could be any size.
function isOversizedPost(request: NextRequest): boolean {
  if (request.method !== "POST") return false;
  if (request.nextUrl.pathname !== "/requests/new") return false;
  const length = request.headers.get("content-length");
  if (length === null) return true;
  return !(Number(length) <= MAX_DOCUMENT_BYTES + FORM_OVERHEAD);
}

// Gives every visitor without one a random id, used as the analytics distinct id.
export function proxy(request: NextRequest) {
  if (isOversizedPost(request)) {
    return new NextResponse("The file is too large.", { status: 413 });
  }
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
