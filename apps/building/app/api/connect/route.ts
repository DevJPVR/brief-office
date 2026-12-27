import { getBuilding } from "@building/lib/building";
import { readSession, requireSameOrigin, respond } from "@building/lib/http";

export const POST = (request: Request) =>
  respond(async () => {
    requireSameOrigin(request);
    return { code: await getBuilding().createConnectCode(readSession(request)) };
  });
