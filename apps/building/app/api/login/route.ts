import { getConfig } from "@building/lib/config";
import { startLogin } from "@building/lib/google";
import { attemptCookie, redirectTo, respond } from "@building/lib/http";

export const GET = () =>
  respond(async () => {
    const { attempt, url } = startLogin(getConfig());
    return redirectTo(url, [attemptCookie(attempt)]);
  });

// Every login needs fresh random values, so this must never be prerendered.
export const dynamic = "force-dynamic";
