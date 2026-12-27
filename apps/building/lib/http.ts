import { BuildingError, SESSION_SECONDS } from "./service";

const COOKIE = "building_session";
const MAX_BODY_BYTES = 16 * 1024;

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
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

/** Pages may only change data from this same site. */
export const requireSameOrigin = (request: Request) => {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (!origin || !host || !URL.canParse(origin) || new URL(origin).host !== host) {
    throw new BuildingError(403, "Pedido recusado.");
  }
};

export const readSession = (request: Request): string => {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const [name, value] = part.trim().split("=");
    if (name === COOKIE) return value ?? "";
  }
  return "";
};

export const withSession = (session: string) =>
  json({ ok: true }, 200, {
    "Set-Cookie": `${COOKIE}=${session}; Path=/; Max-Age=${SESSION_SECONDS}; HttpOnly; Secure; SameSite=Lax`,
  });

export const readBody = async (request: Request): Promise<Record<string, unknown>> => {
  const tooLarge = () => new BuildingError(413, "Pedido demasiado grande.");
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) throw tooLarge();
  const text = await request.text();
  if (Buffer.byteLength(text) > MAX_BODY_BYTES) throw tooLarge();
  try {
    const body: unknown = JSON.parse(text);
    if (typeof body === "object" && body !== null) return body as Record<string, unknown>;
  } catch {
    // Reported below.
  }
  throw new BuildingError(400, "Pedido inválido.");
};
