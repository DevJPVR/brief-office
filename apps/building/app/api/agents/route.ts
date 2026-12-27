import { getBuilding } from "@building/lib/building";
import { readBody, readSession, requireSameOrigin, respond } from "@building/lib/http";

/** Renames, removes or brings back one of the caller's own agents. */
export const POST = (request: Request) =>
  respond(async () => {
    requireSameOrigin(request);
    await getBuilding().changeAgent(readSession(request), await readBody(request));
  });
