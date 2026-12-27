import { getBuilding } from "@building/lib/building";
import { readBody, readSession, requireSameOrigin, respond } from "@building/lib/http";

/** Asks everyone for help, or closes the caller's own request. */
export const POST = (request: Request) =>
  respond(async () => {
    requireSameOrigin(request);
    await getBuilding().askForHelp(readSession(request), await readBody(request));
  });
