import { getBuilding } from "@building/lib/building";
import { readBody, respond } from "@building/lib/http";

// Called by the connector, which proves itself with the one-time code.
export const POST = (request: Request) =>
  respond(async () => {
    const { code } = await readBody(request);
    return { token: await getBuilding().claimConnectCode(code) };
  });
