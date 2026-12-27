import { getBuilding } from "@building/lib/building";
import { readBody, readSession, requireSameOrigin, respond } from "@building/lib/http";

/** What the team shared about this week, or about last week. */
export const GET = (request: Request) =>
  respond(() =>
    getBuilding().week(readSession(request), new URL(request.url).searchParams.get("which") === "last" ? 1 : 0),
  );

/** Shares the caller's own part, or takes it back when it is empty. */
export const POST = (request: Request) =>
  respond(async () => {
    requireSameOrigin(request);
    await getBuilding().shareWeek(readSession(request), await readBody(request));
  });
