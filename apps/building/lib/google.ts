import { createHash, randomBytes } from "node:crypto";
import type { Config } from "./config";
import type { Identity } from "./service";

/** What must survive in the browser between leaving for Google and coming back. */
export type LoginAttempt = { state: string; nonce: string; verifier: string };
export type LoginProblem = "dominio" | "cancelado" | "falhou";

export class LoginError extends Error {
  constructor(
    readonly problem: LoginProblem,
    detail: string,
  ) {
    super(detail);
  }
}

const random = () => randomBytes(32).toString("base64url");
const redirectUri = (config: Config) => `${config.origin}/api/login/callback`;

export const startLogin = (config: Config): { attempt: LoginAttempt; url: string } => {
  const attempt = { state: random(), nonce: random(), verifier: random() };
  const url = new URL(config.google.authorizeUrl);
  url.search = new URLSearchParams({
    client_id: config.google.clientId,
    redirect_uri: redirectUri(config),
    response_type: "code",
    scope: "openid email profile",
    state: attempt.state,
    nonce: attempt.nonce,
    code_challenge: createHash("sha256").update(attempt.verifier).digest("base64url"),
    code_challenge_method: "S256",
    // Only tidies Google's account list. The real check is on the token below.
    hd: config.emailDomain,
    prompt: "select_account",
  }).toString();
  return { attempt, url: url.toString() };
};

const decodeClaims = (idToken: unknown): Record<string, unknown> => {
  try {
    return JSON.parse(Buffer.from(String(idToken).split(".")[1], "base64url").toString("utf8"));
  } catch {
    throw new LoginError("falhou", "Google returned an unreadable ID token.");
  }
};

/** Exchanges the code and returns who signed in, if they belong to the allowed domain. */
export const finishLogin = async (
  config: Config,
  attempt: LoginAttempt | null,
  params: URLSearchParams,
): Promise<Identity> => {
  if (!attempt || params.get("state") !== attempt.state) {
    throw new LoginError("falhou", "The login attempt is unknown or expired.");
  }
  if (params.get("error") === "access_denied") throw new LoginError("cancelado", "The user cancelled.");
  const code = params.get("code");
  if (!code) throw new LoginError("falhou", `Google refused: ${params.get("error")}`);

  const response = await fetch(config.google.tokenUrl, {
    method: "POST",
    body: new URLSearchParams({
      code,
      client_id: config.google.clientId,
      client_secret: config.google.clientSecret,
      redirect_uri: redirectUri(config),
      grant_type: "authorization_code",
      code_verifier: attempt.verifier,
    }),
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new LoginError("falhou", `Google's token endpoint answered ${response.status}.`);

  // The token comes straight from Google over HTTPS, in exchange for our secret,
  // so its origin is certain without checking the signature. Its content is not.
  const claims = decodeClaims((await response.json()).id_token);
  const issuers = [config.google.issuer, config.google.issuer.replace(/^https:\/\//, "")];
  if (
    !issuers.includes(String(claims.iss)) ||
    claims.aud !== config.google.clientId ||
    claims.nonce !== attempt.nonce ||
    typeof claims.exp !== "number" ||
    claims.exp * 1000 <= Date.now() ||
    typeof claims.sub !== "string" ||
    !claims.sub ||
    typeof claims.email !== "string"
  ) {
    throw new LoginError("falhou", "Google's ID token failed validation.");
  }
  const verified = claims.email_verified === true || claims.email_verified === "true";
  const inDomain =
    String(claims.hd ?? "").toLowerCase() === config.emailDomain &&
    claims.email.toLowerCase().endsWith(`@${config.emailDomain}`);
  if (!verified || !inDomain) throw new LoginError("dominio", "The account is outside the allowed domain.");
  return { email: claims.email, name: typeof claims.name === "string" ? claims.name : "", subject: claims.sub };
};
