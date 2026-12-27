import { getBuilding } from "@building/lib/building";
import { readSession, respond } from "@building/lib/http";

export const GET = (request: Request) =>
  respond(() => getBuilding().view(readSession(request)));
