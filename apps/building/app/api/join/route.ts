import { getBuilding } from "@building/lib/building";
import { readBody, requireSameOrigin, respond, withSession } from "@building/lib/http";

export const POST = (request: Request) =>
  respond(async () => {
    requireSameOrigin(request);
    const { code, name } = await readBody(request);
    return withSession(await getBuilding().join(code, name));
  });
