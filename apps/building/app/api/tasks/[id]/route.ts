import { getBuilding } from "@building/lib/building";
import { readSession, respond } from "@building/lib/http";

/** The ClickUp tasks of the person of a floor. */
export const GET = (request: Request, { params }: { params: Promise<{ id: string }> }) =>
  respond(async () => getBuilding().tasks(readSession(request), (await params).id));
