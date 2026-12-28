import { getBuilding } from "@building/lib/building";
import { readSession, respond } from "@building/lib/http";

export const GET = (request: Request, { params }: { params: Promise<{ id: string }> }) =>
  respond(async () => ({ items: await getBuilding().layout(readSession(request), (await params).id) }));
