import { getBuilding } from "@building/lib/building";
import { readBody, readSession, requireSameOrigin, respond } from "@building/lib/http";

export const POST = (request: Request) =>
  respond(async () => {
    requireSameOrigin(request);
    const { memberId } = await readBody(request);
    return { code: await getBuilding().createInvite(readSession(request), memberId) };
  });
