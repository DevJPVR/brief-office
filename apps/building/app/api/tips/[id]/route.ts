import { getBuilding } from "@building/lib/building";
import { readBody, readSession, requireSameOrigin, respond } from "@building/lib/http";

type Context = { params: Promise<{ id: string }> };

/** Says that a tip was useful, or takes it back. */
export const POST = (request: Request, { params }: Context) =>
  respond(async () => {
    requireSameOrigin(request);
    await getBuilding().markTip(readSession(request), (await params).id, await readBody(request));
  });

export const DELETE = (request: Request, { params }: Context) =>
  respond(async () => {
    requireSameOrigin(request);
    await getBuilding().removeTip(readSession(request), (await params).id);
  });
