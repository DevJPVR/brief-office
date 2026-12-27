import { getBuilding } from "@building/lib/building";
import { readBody, readToken, respond } from "@building/lib/http";

// Called by the connector, which proves itself with its key.
export const POST = (request: Request) =>
  respond(async () => {
    await getBuilding().report(readToken(request), await readBody(request));
  });
