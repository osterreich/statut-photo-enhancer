import { NextResponse } from "next/server";

import { cognito } from "@/server/services/cognito";

export async function logout(request: Request) {
  if (!cognito) return new Response(null, { status: 404 });
  if (request.headers.get("origin") !== cognito.homeUrl.origin) {
    return new Response(null, { status: 403 });
  }

  const url = new URL("/logout", cognito.domain);
  url.searchParams.set("client_id", cognito.clientId);
  url.searchParams.set("logout_uri", cognito.homeUrl.href);

  const response = NextResponse.redirect(url, 303);
  response.cookies.set(cognito.sessionCookie, "", { ...cognito.cookieOptions, maxAge: 0 });
  response.cookies.set(cognito.flowCookie, "", { ...cognito.cookieOptions, maxAge: 0 });
  return response;
}
