import { NextRequest, NextResponse } from "next/server";
import {
  consumeOAuthStateCookie,
  getAllowedEmail,
  setSessionCookie,
} from "@/lib/auth";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const state = searchParams.get("state");
  const oauthError = searchParams.get("error");

  if (oauthError) {
    return NextResponse.redirect(new URL(`/login?error=oauth_denied`, origin));
  }

  const expectedState = await consumeOAuthStateCookie();
  if (!code || !state || !expectedState || state !== expectedState) {
    return NextResponse.redirect(new URL(`/login?error=invalid_state`, origin));
  }

  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    return NextResponse.redirect(new URL(`/login?error=missing_config`, origin));
  }

  const redirectUri = `${origin}/api/auth/callback/google`;

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
  });

  if (!tokenRes.ok) {
    return NextResponse.redirect(new URL(`/login?error=token_exchange`, origin));
  }

  const tokenData = (await tokenRes.json()) as { access_token?: string };
  if (!tokenData.access_token) {
    return NextResponse.redirect(new URL(`/login?error=token_exchange`, origin));
  }

  const userRes = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  });

  if (!userRes.ok) {
    return NextResponse.redirect(new URL(`/login?error=userinfo_failed`, origin));
  }

  const profile = (await userRes.json()) as {
    email?: string;
    email_verified?: boolean;
    name?: string;
    picture?: string;
  };

  const allowedEmail = getAllowedEmail();
  if (
    !profile.email ||
    !profile.email_verified ||
    profile.email.toLowerCase() !== allowedEmail
  ) {
    return NextResponse.redirect(new URL(`/login?error=unauthorized`, origin));
  }

  await setSessionCookie({
    email: profile.email,
    name: profile.name || profile.email,
    picture: profile.picture,
  });

  return NextResponse.redirect(new URL("/", origin));
}
