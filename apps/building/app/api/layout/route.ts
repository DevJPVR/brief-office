import { getBuilding } from "@building/lib/building";
import { readBody, readSession, requireSameOrigin, respond } from "@building/lib/http";
import { MAX_LAYOUT_BYTES } from "@building/lib/layout";

/** Saves how the caller's own floor is furnished, or goes back to the original. */
export const POST = (request: Request) =>
  respond(async () => {
    requireSameOrigin(request);
    await getBuilding().saveLayout(readSession(request), await readBody(request, MAX_LAYOUT_BYTES));
  });
