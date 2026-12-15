import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import { cognito, verifyCognitoIdToken } from "@/server/services/cognito";
import { claimGuestSession } from "@/server/repositories/guest-session";
import { logger } from "@/server/helpers/logger";
import { getPhotoSessionHash, PHOTO_SESSION_COOKIE } from "@/server/services/session";

function redirectAfterLogin(url: URL) {
  return NextResponse.redirect(url, { headers: { "Cache-Control": "no-store" } });
}

export async function completeSignIn(request: Request) {
  const cookieStore = await cookies();
  if (!cognito) return new Response(null, { status: 404 });

  const login = cookieStore.get(cognito.flowCookie)?.value;
  cookieStore.set(cognito.flowCookie, "", { ...cognito.cookieOptions, maxAge: 0 });
  const failed = redirectAfterLogin(new URL("/?auth=failed", cognito.homeUrl));

  try {
    const query = new URL(request.url).searchParams;
    const code = query.get("code");
    const state = query.get("state");
    if (!login || !state) return failed;

    const flow = JSON.parse(login) as {
      state: string;
      nonce: string;
      verifier: string;
      guestId: string | null;
    };
    if (state !== flow.state) return failed;
    if (query.get("error") === "access_denied") {
      return redirectAfterLogin(cognito.homeUrl);
    }
    if (!code || !flow.nonce || !flow.verifier) return failed;

    const guestId = getPhotoSessionHash(cookieStore.get(PHOTO_SESSION_COOKIE)?.value);
    if (flow.guestId && flow.guestId !== guestId) return failed;

    const tokens = await fetch(new URL("/oauth2/token", cognito.domain), {
      method: "POST",
      cache: "no-store",
      body: new URLSearchParams({
        client_id: cognito.clientId,
        code,
        code_verifier: flow.verifier,
        grant_type: "authorization_code",
        redirect_uri: cognito.callbackUrl,
      }),
    });
    if (!tokens.ok) return failed;

    const { id_token: idToken } = await tokens.json();
    if (typeof idToken !== "string") return failed;

    const identity = await verifyCognitoIdToken(cognito, idToken);
    if (identity.nonce !== flow.nonce) return failed;

    if (flow.guestId) {
      await claimGuestSession(flow.guestId, identity.sub);
      cookieStore.delete(PHOTO_SESSION_COOKIE);
    }

    cookieStore.set(cognito.sessionCookie, idToken, {
      ...cognito.cookieOptions,
      expires: new Date(identity.expiresAt * 1000),
    });
    return redirectAfterLogin(cognito.homeUrl);
  } catch (error) {
    logger.error("AUTH", "Google sign-in failed", { error });
    return failed;
  }
}
