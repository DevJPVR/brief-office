import type { LoginAttempt } from "./google";
import { BuildingError, SESSION_SECONDS } from "./service";

const SESSION_COOKIE = "building_session";
const ATTEMPT_COOKIE = "building_login";
const ATTEMPT_SECONDS = 10 * 60;
const MAX_BODY_BYTES = 16 * 1024;

export const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });

/** Runs a handler and turns its result or error into a JSON response. */
export const respond = async (run: () => Promise<unknown>): Promise<Response> => {
  try {
    const result = await run();
    return result instanceof Response ? result : json(result ?? { ok: true });
  } catch (error) {
    if (error instanceof BuildingError) return json({ error: error.message }, error.status);
    console.error("[building] Request failed.", error);
    return json({ error: "Algo correu mal. Tenta de novo." }, 500);
  }
};

/** The key a connector proves itself with. */
export const readToken = (request: Request) =>
  (request.headers.get("authorization") ?? "").replace(/^Bearer /, "");

/** Pages may only change data from this same site. */
export const requireSameOrigin = (request: Request) => {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (!origin || !host || !URL.canParse(origin) || new URL(origin).host !== host) {
    throw new BuildingError(403, "Pedido recusado.");
  }
};

const readCookie = (request: Request, wanted: string): string => {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const [name, value] = part.trim().split("=");
    if (name === wanted) return value ?? "";
  }
  return "";
};

const cookie = (name: string, value: string, seconds: number) =>
  `${name}=${value}; Path=/; Max-Age=${seconds}; HttpOnly; Secure; SameSite=Lax`;

export const readSession = (request: Request) => readCookie(request, SESSION_COOKIE);
export const sessionCookie = (session: string) => cookie(SESSION_COOKIE, session, SESSION_SECONDS);
export const clearSessionCookie = () => cookie(SESSION_COOKIE, "", 0);

export const attemptCookie = (attempt: LoginAttempt) =>
  cookie(ATTEMPT_COOKIE, Buffer.from(JSON.stringify(attempt)).toString("base64url"), ATTEMPT_SECONDS);
export const clearAttemptCookie = () => cookie(ATTEMPT_COOKIE, "", 0);
export const readAttempt = (request: Request): LoginAttempt | null => {
  try {
    return JSON.parse(Buffer.from(readCookie(request, ATTEMPT_COOKIE), "base64url").toString("utf8"));
  } catch {
    return null;
  }
};

export const redirectTo = (location: string, cookies: string[]) => {
  const headers = new Headers({ Location: location, "Cache-Control": "no-store" });
  for (const value of cookies) headers.append("Set-Cookie", value);
  return new Response(null, { status: 302, headers });
};

export const readBody = async (request: Request, maxBytes = MAX_BODY_BYTES): Promise<Record<string, unknown>> => {
  const tooLarge = () => new BuildingError(413, "Pedido demasiado grande.");
  if (Number(request.headers.get("content-length") ?? 0) > maxBytes) throw tooLarge();
  const text = await request.text();
  if (Buffer.byteLength(text) > maxBytes) throw tooLarge();
  try {
    const body: unknown = JSON.parse(text);
    if (typeof body === "object" && body !== null) return body as Record<string, unknown>;
  } catch {
    // Reported below.
  }
  throw new BuildingError(400, "Pedido inválido.");
};
