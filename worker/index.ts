import {
  DEFAULT_LOCALE,
  isLocale,
  LOCALE_COOKIE,
  LOCALES,
  type Locale,
} from "../lib/i18n/config";

interface Env {
  ASSETS: { fetch: (request: Request | string) => Promise<Response> };
}

function fromAcceptLanguage(header: string | null): Locale | undefined {
  if (!header) return undefined;
  return header
    .split(",")
    .map((part) => {
      const [tag, q] = part.trim().split(";q=");
      return { tag: tag.toLowerCase(), q: q ? Number(q) : 1 };
    })
    .sort((a, b) => b.q - a.q)
    .map(({ tag }) => tag.split("-")[0])
    .find(isLocale);
}

function fromCookie(header: string | null): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === LOCALE_COOKIE) return decodeURIComponent(rest.join("="));
  }
  return undefined;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;

    const hasLocale = LOCALES.some(
      (locale) => pathname === `/${locale}` || pathname.startsWith(`/${locale}/`)
    );
    const isAsset = pathname.startsWith("/_next/") || /\.[^/]+$/.test(pathname);

    if (!hasLocale && !isAsset) {
      const cookie = fromCookie(request.headers.get("cookie"));
      const locale = isLocale(cookie)
        ? cookie
        : fromAcceptLanguage(request.headers.get("accept-language")) ??
          DEFAULT_LOCALE;
      url.pathname = `/${locale}${pathname === "/" ? "" : pathname}`;
      return Response.redirect(url.toString(), 307);
    }

    const response = await env.ASSETS.fetch(request);
    if (response.status !== 404) return response;

    const notFound = await env.ASSETS.fetch(new URL("/404.html", url).toString());
    return new Response(notFound.body, { status: 404, headers: notFound.headers });
  },
};
