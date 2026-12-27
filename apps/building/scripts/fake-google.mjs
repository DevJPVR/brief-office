// A stand-in for Google's login, for development and tests only. It lets you
// sign in as anyone, and production never uses it (see lib/config.ts).
import { createHash, randomBytes } from "node:crypto";
import http from "node:http";

const PORT = Number(process.env.FAKE_GOOGLE_PORT ?? 3199);
const origin = `http://localhost:${PORT}`;
const codes = new Map();
const escape = (text) => String(text ?? "").replace(/[&<>"]/g, (char) => `&#${char.charCodeAt(0)};`);

http
  .createServer(async (request, response) => {
    const url = new URL(request.url, origin);
    if (url.pathname === "/authorize") {
      const hidden = ["redirect_uri", "state", "nonce", "client_id", "code_challenge"]
        .map((name) => `<input type="hidden" name="${name}" value="${escape(url.searchParams.get(name))}">`)
        .join("");
      const domain = escape(url.searchParams.get("hd"));
      response.setHeader("Content-Type", "text/html; charset=utf-8");
      response.end(`<!doctype html><title>Login de teste</title><h1>Login de teste</h1>
        <form action="/choose">${hidden}
        <p><label>Nome <input name="name" value="Ana"></label>
        <p><label>Email <input name="email" value="ana@${domain}"></label>
        <p><button>Entrar</button></form>`);
      return;
    }
    if (url.pathname === "/choose") {
      const code = randomBytes(16).toString("hex");
      codes.set(code, Object.fromEntries(url.searchParams));
      const back = new URL(url.searchParams.get("redirect_uri"));
      back.search = new URLSearchParams({ code, state: url.searchParams.get("state") }).toString();
      response.writeHead(302, { Location: back.toString() }).end();
      return;
    }
    if (url.pathname === "/token" && request.method === "POST") {
      let text = "";
      for await (const chunk of request) text += chunk;
      const body = new URLSearchParams(text);
      const login = codes.get(body.get("code"));
      codes.delete(body.get("code"));
      const challenge = createHash("sha256").update(body.get("code_verifier") ?? "").digest("base64url");
      if (!login || challenge !== login.code_challenge) {
        response.writeHead(400).end();
        return;
      }
      const claims = {
        iss: origin,
        aud: login.client_id,
        sub: createHash("sha256").update(login.email).digest("hex"),
        email: login.email,
        email_verified: true,
        hd: login.email.split("@")[1],
        name: login.name,
        nonce: login.nonce,
        exp: Math.floor(Date.now() / 1000) + 3600,
      };
      const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
      response.setHeader("Content-Type", "application/json");
      response.end(JSON.stringify({ id_token: `${encode({ alg: "none" })}.${encode(claims)}.` }));
      return;
    }
    response.writeHead(404).end();
  })
  .listen(PORT, "127.0.0.1", () => console.log(`Test login at ${origin}`));
