import { getBuilding } from "@building/lib/building";
import { readSession, requireSameOrigin, respond } from "@building/lib/http";

export const DELETE = (request: Request, { params }: { params: Promise<{ id: string }> }) =>
  respond(async () => {
    requireSameOrigin(request);
    await getBuilding().removeMember(readSession(request), (await params).id);
  });
