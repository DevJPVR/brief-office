import { getBuilding } from "@building/lib/building";
import { readSession, respond } from "@building/lib/http";

export const GET = (request: Request) =>
  respond(async () => {
    const days = Number(new URL(request.url).searchParams.get("days") ?? 7);
    return { periods: await getBuilding().history(readSession(request), days) };
  });
