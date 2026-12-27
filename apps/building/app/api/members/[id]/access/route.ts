import { getBuilding } from "@building/lib/building";
import { readSession, requireSameOrigin, respond } from "@building/lib/http";

export const POST = (request: Request, { params }: { params: Promise<{ id: string }> }) =>
  respond(async () => {
    requireSameOrigin(request);
    await getBuilding().restoreAccess(readSession(request), (await params).id);
  });
