import { getBuilding } from "@building/lib/building";
import { readBody, respond } from "@building/lib/http";

// Called by the connector, which proves itself with its key.
export const POST = (request: Request) =>
  respond(async () => {
    const token = (request.headers.get("authorization") ?? "").replace(/^Bearer /, "");
    await getBuilding().report(token, await readBody(request));
  });
