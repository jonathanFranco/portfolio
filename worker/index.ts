import {
  DEFAULT_LOCALE,
  isLocale,
  LOCALE_COOKIE,
  LOCALES,
  type Locale,
} from "../lib/i18n/config";
import { DEFAULT_SITE_URL } from "../lib/site";

declare class HTMLRewriter {
  on(
    selector: string,
    handlers: { element(el: { getAttribute(n: string): string | null; setAttribute(n: string, v: string): void }): void }
  ): HTMLRewriter;
  transform(response: Response): Response;
}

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

function withOrigin(response: Response, origin: string): Response {
  const type = response.headers.get("content-type") ?? "";
  if (!type.includes("text/html") || origin === DEFAULT_SITE_URL) return response;
  const swap = (attr: string) => ({
    element(el: { getAttribute(n: string): string | null; setAttribute(n: string, v: string): void }) {
      const value = el.getAttribute(attr);
      if (value?.startsWith(DEFAULT_SITE_URL)) {
        el.setAttribute(attr, origin + value.slice(DEFAULT_SITE_URL.length));
      }
    },
  });
  return new HTMLRewriter()
    .on("meta[content]", swap("content"))
    .on("link[href]", swap("href"))
    .transform(response);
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
    if (response.status !== 404) return withOrigin(response, url.origin);

    const notFound = await env.ASSETS.fetch(new URL("/404.html", url).toString());
    return new Response(notFound.body, { status: 404, headers: notFound.headers });
  },
};
