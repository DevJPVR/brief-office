import { getBuilding } from "@building/lib/building";
import { readBody, readSession, requireSameOrigin, respond } from "@building/lib/http";

/** Says what the caller is doing now, or stops saying it. */
export const POST = (request: Request) =>
  respond(async () => {
    requireSameOrigin(request);
    await getBuilding().setPresence(readSession(request), await readBody(request));
  });
