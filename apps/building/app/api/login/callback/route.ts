import { getBuilding } from "@building/lib/building";
import { getConfig } from "@building/lib/config";
import { finishLogin, LoginError } from "@building/lib/google";
import { clearAttemptCookie, readAttempt, redirectTo, respond, sessionCookie } from "@building/lib/http";
import { BuildingError } from "@building/lib/service";

const problemOf = (error: unknown) => {
  if (error instanceof LoginError) return error.problem;
  if (error instanceof BuildingError) return error.status === 409 ? "cheio" : "retirado";
  return "falhou";
};

export const GET = (request: Request) =>
  respond(async () => {
    const config = getConfig();
    try {
      const identity = await finishLogin(config, readAttempt(request), new URL(request.url).searchParams);
      const session = await getBuilding().login(identity);
      return redirectTo(`${config.origin}/`, [sessionCookie(session), clearAttemptCookie()]);
    } catch (error) {
      const problem = problemOf(error);
      if (problem === "falhou") console.error("[building] Login failed.", error);
      return redirectTo(`${config.origin}/?erro=${problem}`, [clearAttemptCookie()]);
    }
  });
