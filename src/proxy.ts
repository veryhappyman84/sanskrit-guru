import { NextResponse, type NextRequest } from "next/server";
import { LOCALES, negotiateLocale } from "@/modules/i18n/config";

/** Redirect locale-less paths (e.g. "/") to "/{locale}/..." based on Accept-Language. */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const hasLocale = LOCALES.some(
    (locale) => pathname === `/${locale}` || pathname.startsWith(`/${locale}/`),
  );
  if (hasLocale) return;

  const locale = negotiateLocale(request.headers.get("accept-language"));
  const url = request.nextUrl.clone();
  url.pathname = `/${locale}${pathname === "/" ? "" : pathname}`;
  return NextResponse.redirect(url);
}

export const config = {
  // Skip API routes, Next internals and files with an extension (favicon.ico, etc.).
  matcher: ["/((?!api|_next|.*\\..*).*)"],
};
