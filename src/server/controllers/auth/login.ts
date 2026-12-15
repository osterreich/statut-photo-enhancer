import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import { cognito } from "@/server/services/cognito";
import { getPhotoSessionHash, PHOTO_SESSION_COOKIE } from "@/server/services/session";

export async function login() {
  const cookieStore = await cookies();
  if (!cognito) return new Response(null, { status: 404 });

  const state = randomBytes(32).toString("base64url");
  const nonce = randomBytes(32).toString("base64url");
  const verifier = randomBytes(32).toString("base64url");
  const guestId = getPhotoSessionHash(cookieStore.get(PHOTO_SESSION_COOKIE)?.value);

  const url = new URL("/oauth2/authorize", cognito.domain);
  url.search = new URLSearchParams({
    client_id: cognito.clientId,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
    identity_provider: "Google",
    nonce,
    prompt: "select_account",
    redirect_uri: cognito.callbackUrl,
    response_type: "code",
    scope: "openid",
    state,
  }).toString();

  const response = NextResponse.redirect(url);
  response.headers.set("Cache-Control", "no-store");
  response.cookies.set(cognito.flowCookie, JSON.stringify({ state, nonce, verifier, guestId }), {
    ...cognito.cookieOptions,
    maxAge: 600,
  });
  return response;
}
