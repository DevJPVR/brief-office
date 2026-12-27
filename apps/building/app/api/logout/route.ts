import { getBuilding } from "@building/lib/building";
import { clearSessionCookie, json, readSession, requireSameOrigin, respond } from "@building/lib/http";

export const POST = (request: Request) =>
  respond(async () => {
    requireSameOrigin(request);
    await getBuilding().logout(readSession(request));
    return json({ ok: true }, 200, { "Set-Cookie": clearSessionCookie() });
  });
