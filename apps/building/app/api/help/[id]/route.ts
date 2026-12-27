import { getBuilding } from "@building/lib/building";
import { readBody, readSession, requireSameOrigin, respond } from "@building/lib/http";

/** Offers to help someone, or takes the offer back. */
export const POST = (request: Request, { params }: { params: Promise<{ id: string }> }) =>
  respond(async () => {
    requireSameOrigin(request);
    await getBuilding().offerHelp(readSession(request), (await params).id, await readBody(request));
  });
