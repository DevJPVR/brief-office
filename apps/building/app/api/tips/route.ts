import { getBuilding } from "@building/lib/building";
import { readBody, readSession, requireSameOrigin, respond } from "@building/lib/http";

export const GET = (request: Request) =>
  respond(async () => ({ tips: await getBuilding().tips(readSession(request)) }));

export const POST = (request: Request) =>
  respond(async () => {
    requireSameOrigin(request);
    await getBuilding().addTip(readSession(request), await readBody(request));
  });
