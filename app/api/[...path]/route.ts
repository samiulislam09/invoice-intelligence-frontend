/**
 * Passes requests to the backend and adds the API key, so the key never reaches the browser.
 * The session token is kept in a cookie that scripts on the page can't read.
 */
import { cookies } from "next/headers";
import { SESSION_COOKIE } from "@/lib/session";

const API_URL = process.env.API_URL ?? "http://127.0.0.1:8000";
const API_KEY = process.env.API_KEY ?? "";
// Vercel sets its variable to the production address of the project.
const HOSTS = `${process.env.ALLOWED_HOSTS ?? "localhost,127.0.0.1"},${process.env.VERCEL_PROJECT_PRODUCTION_URL ?? ""}`
  .split(",").map((h) => h.trim()).filter(Boolean);
const PASS_BACK = ["content-type", "content-length", "content-disposition", "cache-control"];

function problem(status: number, detail: string) {
  return Response.json({ detail }, { status });
}

async function forward(request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  // The key is added for whoever asks, so only this site's own pages may ask.
  const host = (request.headers.get("host") ?? "").replace(/:\d+$/, "");
  if (!HOSTS.includes(host)) return problem(403, "This host name is not allowed.");
  const site = request.headers.get("sec-fetch-site");
  const origin = request.headers.get("origin");
  const foreign = site ? site !== "same-origin" && site !== "none" : origin && new URL(origin).host !== request.headers.get("host");
  if (foreign) return problem(403, "Requests from other sites are not allowed.");

  const { path } = await params;
  const target = `${API_URL}/api/${path.map(encodeURIComponent).join("/")}${new URL(request.url).search}`;
  const headers = new Headers({ "X-API-Key": API_KEY });
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) headers.set("authorization", `Bearer ${token}`);
  const type = request.headers.get("content-type");
  if (type) headers.set("content-type", type);
  const hasBody = request.method !== "GET" && request.body !== null;
  try {
    const response = await fetch(target, {
      method: request.method,
      headers,
      body: hasBody ? request.body : undefined,
      cache: "no-store",
      signal: request.signal,
      ...(hasBody ? { duplex: "half" } : {}),
    } as RequestInit);
    const route = path.join("/");
    if (response.ok && (route === "auth/login" || route === "auth/signup")) {
      const session = await response.json();
      const https = (request.headers.get("x-forwarded-proto") ?? new URL(request.url).protocol).startsWith("https");
      jar.set(SESSION_COOKIE, session.token, { httpOnly: true, sameSite: "lax", secure: https, path: "/", expires: new Date(session.expires_at) });
      return Response.json(session.user, { status: response.status, headers: { "cache-control": "no-store" } });
    }
    if (route === "auth/logout" || (response.status === 401 && token)) jar.delete(SESSION_COOKIE);
    const back = new Headers({ vary: "Cookie" }); // a page image kept by the browser is not shown to the next account
    for (const name of PASS_BACK) {
      const value = response.headers.get(name);
      if (value) back.set(name, value);
    }
    return new Response(response.status === 204 ? null : response.body, { status: response.status, headers: back });
  } catch {
    return problem(502, "The backend can't be reached. Is it running?");
  }
}

export { forward as GET, forward as POST, forward as PATCH, forward as DELETE };
