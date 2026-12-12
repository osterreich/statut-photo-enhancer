import { createRemoteJWKSet, jwtVerify } from "jose";
import { cookies } from "next/headers";

function readCognitoConfig() {
  const clientId = process.env.COGNITO_APP_CLIENT_ID?.trim();
  const domain = process.env.COGNITO_DOMAIN?.trim();
  const userPoolId = process.env.COGNITO_USER_POOL_ID?.trim();
  const appUrl = process.env.APP_URL?.trim();
  if (!clientId || !domain || !userPoolId || !appUrl) return null;

  const region = userPoolId.split("_")[0];
  const issuer = `https://cognito-idp.${region}.amazonaws.com/${userPoolId}`;
  const homeUrl = new URL("/", appUrl);
  const secure = homeUrl.protocol === "https:";
  const cookiePrefix = secure ? "__Host-" : "";

  return {
    clientId,
    domain,
    issuer,
    keys: createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`)),
    homeUrl,
    callbackUrl: new URL("/api/auth/callback", homeUrl).href,
    flowCookie: `${cookiePrefix}cognito_login`,
    sessionCookie: `${cookiePrefix}cognito_session`,
    cookieOptions: { httpOnly: true, path: "/", sameSite: "lax", secure } as const,
  };
}

export const cognito = readCognitoConfig();

export async function verifyCognitoIdToken(
  config: NonNullable<typeof cognito>,
  token: string,
) {
  const { payload } = await jwtVerify(token, config.keys, {
    algorithms: ["RS256"],
    audience: config.clientId,
    issuer: config.issuer,
    requiredClaims: ["sub", "exp"],
  });

  if (payload.token_use !== "id" || !payload.sub || !payload.exp) {
    throw new Error("Invalid Cognito ID token");
  }

  return { sub: payload.sub, expiresAt: payload.exp, nonce: payload.nonce };
}

export async function getAuthenticatedUserId(): Promise<string | null> {
  if (!cognito) return null;

  const token = (await cookies()).get(cognito.sessionCookie)?.value;
  if (!token) return null;

  try {
    const { sub } = await verifyCognitoIdToken(cognito, token);
    return sub;
  } catch {
    return null;
  }
}
