import { clerkMiddleware } from "@clerk/nextjs/server";
import {
  NextResponse,
  type NextRequest,
  type NextFetchEvent,
} from "next/server";
import { authProvider, clerkConfigured } from "./lib/auth-config";
const clerk = clerkMiddleware();
export default async function proxy(
  request: NextRequest,
  event: NextFetchEvent,
) {
  if (authProvider() !== "clerk" || !clerkConfigured())
    return NextResponse.next();
  // Routes retain their existing JSON guards; signed Meta webhooks stay public.
  const response = await clerk(request, event);
  // Clerk uses a same-URL rewrite to forward verified auth headers. In the
  // persistent Next server its public Host can differ from the bind hostname,
  // which otherwise turns that rewrite into a recursive external proxy request.
  // Continue locally while retaining Clerk's request-header overrides and cookies.
  if (
    response &&
    response.headers.get("x-middleware-rewrite") === request.url
  ) {
    response.headers.delete("x-middleware-rewrite");
    response.headers.set("x-middleware-next", "1");
  }
  return response;
}
export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
