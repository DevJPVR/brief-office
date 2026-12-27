const required = (name: string): string => {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`The building is not configured: ${name} is missing.`);
  return value;
};

/** Read on use, so a build does not need the production values. */
export const getConfig = () => {
  const isProduction = process.env.NODE_ENV === "production";
  const vercelHost = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  const url =
    process.env.BUILDING_URL?.trim() ||
    (vercelHost ? `https://${vercelHost}` : isProduction ? required("BUILDING_URL") : "http://localhost:3100");
  // Lets development and tests use a stand-in for Google. Never read in production.
  const fakeGoogle = isProduction ? undefined : process.env.BUILDING_FAKE_GOOGLE_URL;
  return {
    origin: new URL(url).origin,
    emailDomain: required("ALLOWED_EMAIL_DOMAIN").toLowerCase(),
    google: {
      clientId: required("GOOGLE_CLIENT_ID"),
      clientSecret: required("GOOGLE_CLIENT_SECRET"),
      issuer: fakeGoogle ?? "https://accounts.google.com",
      authorizeUrl: fakeGoogle ? `${fakeGoogle}/authorize` : "https://accounts.google.com/o/oauth2/v2/auth",
      tokenUrl: fakeGoogle ? `${fakeGoogle}/token` : "https://oauth2.googleapis.com/token",
    },
  };
};
export type Config = ReturnType<typeof getConfig>;
