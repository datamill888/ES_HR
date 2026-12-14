// Worksphere sign-in for an Incorta app (one built on Incorta's app sign-in, @incorta/auth).
//
// It ADDS a way in and changes nothing else. When the app is opened inside Worksphere (Worksphere adds
// ?ws_signin=1, or the page was framed by Worksphere) and the person has no Incorta session in the app
// yet, the app asks Worksphere instead of Incorta's sign-in page. Worksphere sends a signed-in person
// straight back, and the app starts its own normal Incorta session for them, so everything else in the
// app (getServerSession, incorta.forRequest, the SQL Interface) works unchanged, with that person's
// permissions. Opened any other way, or if anything goes wrong, the app's own Incorta sign-in runs as
// always.
//
// Needs: the secrets Worksphere gives the apps it manages (WORKSPHERE_URL, WORKSPHERE_APP_KEY), and
// "Sign in through Worksphere" turned on for the app in Worksphere (App Builder → More → Production).
// Until it's turned on the module stays dormant: the app signs in with Incorta only.
//
// Wire it in src/server.ts, just BEFORE the Incorta auth gate (which stays exactly as it is):
//
//   import { worksphereSignin } from "./server/worksphere-signin";
//   …
//   const viaWorksphere = await worksphereSignin(request);
//   if (viaWorksphere) return viaWorksphere;
//   const authResponse = await handleAuthRequest(request);   // unchanged
import { createCipheriv, createHash, randomBytes } from "node:crypto";
import process from "node:process";

import { getServerSession } from "./auth";

const CALLBACK = "/__ws-signin/callback";
const VIA = "ws_signin_via"; // signed in this way: sign in this way again when it runs out
const FLOW = "ws_signin_flow"; // one sign-in in progress (state + PKCE verifier)
const SKIP = "ws_signin_skip"; // Worksphere said no: use the app's own sign-in for a while
const TRIES = "ws_signin_tries"; // sign-ins started in the last two minutes (stops a loop)
const SESSION_HOURS = 12; // @incorta/auth's default session length

const env = (k: string) => (process.env[k] ?? "").trim();
// Worksphere's public address (always https outside local development).
const base = () => env("WORKSPHERE_URL").replace(/\/+$/, "").replace(/^http:\/\/(?!localhost|127\.)/i, "https://");
const configured = () => Boolean(base() && env("WORKSPHERE_APP_KEY") && env("INCORTA_AUTH_SECRET"));

const b64u = (b: Buffer | string) => Buffer.from(b).toString("base64url");

function cookies(request: Request): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0) {
      try { out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim()); } catch { /* skip */ }
    }
  }
  return out;
}

/** Cookies as the app's Incorta sign-in sets them (src/server/auth.ts: SameSite=None + Partitioned unless overridden). */
function cookie(name: string, value: string, maxAge: number): string {
  const lax = env("INCORTA_COOKIE_SAMESITE").toLowerCase() === "lax";
  const part = !lax && !["0", "false"].includes(env("INCORTA_COOKIE_PARTITIONED").toLowerCase());
  return `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=${lax ? "Lax" : "None"}${part ? "; Partitioned" : ""}`;
}

/**
 * The app's Incorta session cookie, sealed exactly as @incorta/auth seals it (a JWE: dir + A256GCM,
 * key = SHA-256 of "incorta-auth:" + INCORTA_AUTH_SECRET, payload {purpose: "session", data}).
 */
function sealSession(data: unknown): string {
  const key = createHash("sha256").update(`incorta-auth:${env("INCORTA_AUTH_SECRET")}`).digest();
  const now = Math.floor(Date.now() / 1000);
  const header = b64u(JSON.stringify({ alg: "dir", enc: "A256GCM" }));
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  c.setAAD(Buffer.from(header, "ascii"));
  const body = Buffer.concat([c.update(JSON.stringify({ purpose: "session", data, iat: now, exp: now + SESSION_HOURS * 3600 }), "utf8"), c.final()]);
  return `${header}..${b64u(iv)}.${b64u(body)}.${b64u(c.getAuthTag())}`;
}

function openedInWorksphere(request: Request, url: URL): boolean {
  if (url.searchParams.get("ws_signin") === "1") return true;
  const ref = request.headers.get("referer") ?? "";
  try { return Boolean(ref) && new URL(ref).host === new URL(base()).host; } catch { return false; }
}

/** Says once (per reason) in the app's logs why Worksphere's sign-in stepped aside. */
const said = new Set<string>();
function note(why: string) {
  if (said.has(why)) return;
  said.add(why);
  console.warn(`[worksphere-signin] ${why}`);
}

// Which app this is, and whether Worksphere has its sign-in turned on (asked at most once a minute).
// An app made in Worksphere carries this module from the start; it does nothing until it's turned on.
let known: { app: string | null; on: boolean; at: number } | null = null;
async function whoami(): Promise<string | null> {
  if (known && Date.now() - known.at < 60_000) return known.on ? known.app : null;
  let r: Response | null = null;
  try {
    r = await fetch(`${base()}/api/app-services/whoami`, { headers: { authorization: `Bearer ${env("WORKSPHERE_APP_KEY")}` }, signal: AbortSignal.timeout(8000) });
  } catch (e) {
    note(`couldn't reach Worksphere at ${base()}: ${e instanceof Error ? e.message : e}`);
    known = { app: null, on: false, at: Date.now() };
    return null;
  }
  if (!r.ok) {
    note(`Worksphere didn't recognise this app's key (${r.status} from ${base()})`);
    known = { app: null, on: false, at: Date.now() };
    return null;
  }
  const j = (await r.json().catch(() => ({}))) as { app?: string; signin?: boolean };
  // Older Worksphere answers without "signin": treat as on (its sign-in page says no if it isn't).
  known = { app: String(j.app ?? "") || null, on: j.signin !== false, at: Date.now() };
  if (!known.on) note("dormant: Sign in through Worksphere is off for this app in Worksphere");
  return known.on ? known.app : null;
}

const html = (body: string, headers: Headers = new Headers()) => {
  headers.set("content-type", "text/html; charset=utf-8");
  headers.set("cache-control", "no-store");
  return new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Signing in…</title><body style="font:15px system-ui,sans-serif;padding:24px;color:#555">${body}</body>`, { headers });
};

/** Back to where they were going, with the app's own sign-in for a few minutes. */
function giveUp(back: string, why: string): Response {
  console.warn(`[worksphere-signin] gave up, using the app's own sign-in: ${why}`);
  const h = new Headers({ location: back, "cache-control": "no-store" });
  h.append("set-cookie", cookie(SKIP, "1", 600));
  h.append("set-cookie", cookie(FLOW, "", 0));
  h.append("set-cookie", cookie(VIA, "", 0));
  return new Response(null, { status: 302, headers: h });
}

/** A Response for Worksphere's sign-in (start or finish), or null to carry on as usual. */
export async function worksphereSignin(request: Request): Promise<Response | null> {
  if (request.method !== "GET") return null;
  if (!configured()) {
    note("off: WORKSPHERE_URL or WORKSPHERE_APP_KEY isn't set (turn on Sign in through Worksphere in Worksphere)");
    return null;
  }
  const url = new URL(request.url);
  const jar = cookies(request);

  if (url.pathname === CALLBACK) {
    let flow: { state?: string; verifier?: string; back?: string } = {};
    try { flow = JSON.parse(jar[FLOW] ?? "{}"); } catch { /* none */ }
    // Opened from Worksphere with a one-time code already on the link (no round trip, no PKCE: the code
    // is single-use, lasts minutes and only works with this app's key).
    if (url.searchParams.get("state") === "direct") flow = { state: "direct", verifier: "", back: url.searchParams.get("back") ?? "/" };
    const back = flow.back && flow.back.startsWith("/") && !flow.back.startsWith("//") ? flow.back : "/";
    const origin = url.searchParams.get("o") ?? "";
    if (url.searchParams.get("error") || !flow.state || url.searchParams.get("state") !== flow.state || !/^https:\/\/[^/]+$|^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
      const why = url.searchParams.get("error") ? `Worksphere said ${url.searchParams.get("error")}: ${url.searchParams.get("error_description") ?? ""}` : !flow.state ? "the sign-in cookie didn't come back" : url.searchParams.get("state") !== flow.state ? "the sign-in didn't match" : "no app address";
      return giveUp(back, why);
    }
    const form = new URLSearchParams({
      grant_type: "authorization_code", want: "incorta_session", code: url.searchParams.get("code") ?? "",
      redirect_uri: `${origin}${CALLBACK}?o=${encodeURIComponent(origin)}`, code_verifier: flow.verifier ?? "",
    });
    const r = await fetch(`${base()}/api/app-signin/token`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", "x-worksphere-app-key": env("WORKSPHERE_APP_KEY") }, body: form }).catch(() => null);
    const j = (await r?.json().catch(() => null)) as { incorta_session?: { user: unknown; accessToken: string; accessTokenExpiresAt: number } } | null;
    const s = j?.incorta_session;
    if (!r?.ok || !s?.accessToken) {
      return giveUp(back, `sign-in didn't finish (${r?.status ?? "no answer"}): ${String((j as { error_description?: string } | null)?.error_description ?? "")}`);
    }
    const session = { user: s.user, accessToken: s.accessToken, accessTokenExpiresAt: s.accessTokenExpiresAt, createdAt: Date.now() };
    const h = new Headers({ location: back, "cache-control": "no-store" });
    h.append("set-cookie", cookie(env("INCORTA_SESSION_COOKIE") || "incorta_auth_session", sealSession(session), SESSION_HOURS * 3600));
    h.append("set-cookie", cookie(VIA, "1", SESSION_HOURS * 3600));
    h.append("set-cookie", cookie(FLOW, "", 0));
    console.log(`[worksphere-signin] signed in through Worksphere, back to ${back}`);
    return new Response(null, { status: 302, headers: h });
  }

  // Only page loads, only inside Worksphere (or signed in this way before), never right after a "no".
  if (!(request.headers.get("accept") ?? "").includes("text/html") || url.pathname.startsWith("/auth")) return null;
  if (jar[SKIP] || !(openedInWorksphere(request, url) || jar[VIA])) return null;
  const session = await getServerSession(request).catch(() => null);
  if (session && session.accessTokenExpiresAt - Date.now() > 3 * 60_000) return null; // already signed in
  if (jar[FLOW]) return null; // a sign-in just failed to finish: let the app's own sign-in take over
  const tries = Number(jar[TRIES] ?? 0) || 0;
  if (tries >= 2) {
    // Signed in twice in two minutes and still no session that sticks: stop, use the app's own sign-in.
    console.warn(`[worksphere-signin] gave up after ${tries} tries (session ${session ? "too short" : "not kept"}), using the app's own sign-in`);
    const h = new Headers({ location: `${url.pathname}${url.search}`, "cache-control": "no-store" });
    h.append("set-cookie", cookie(SKIP, "1", 600));
    h.append("set-cookie", cookie(TRIES, "", 0));
    return new Response(null, { status: 302, headers: h });
  }
  const app = await whoami();
  if (!app) return null;
  console.log(`[worksphere-signin] start (${session ? "session ending soon" : "no session"}, ${jar[VIA] ? "signed in this way before" : "opened in Worksphere"}, try ${tries + 1})`);

  url.searchParams.delete("ws_signin");
  const state = b64u(randomBytes(16)), verifier = b64u(randomBytes(48));
  const a = new URL(`${base()}/app-signin/authorize`);
  a.searchParams.set("app_id", app);
  a.searchParams.set("state", state);
  a.searchParams.set("code_challenge", b64u(createHash("sha256").update(verifier).digest()));
  a.searchParams.set("code_challenge_method", "S256");
  const h = new Headers();
  h.append("set-cookie", cookie(FLOW, JSON.stringify({ state, verifier, back: `${url.pathname}${url.search}` }), 300));
  h.append("set-cookie", cookie(TRIES, String(tries + 1), 120));
  // Behind the platform's proxy only the browser knows the app's public address, so the page adds it.
  const to = JSON.stringify(a.toString());
  return html(`Signing in with Worksphere…<script>(function(){var o=location.origin;location.replace(${to}+"&redirect_uri="+encodeURIComponent(o+${JSON.stringify(CALLBACK)}+"?o="+encodeURIComponent(o)))})()</script>`, h);
}
