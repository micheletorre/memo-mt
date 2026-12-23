import "server-only";
import crypto from "node:crypto";
import { cookies } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
import type { SessionUser } from "./types";

const SESSION_COOKIE = "memo_session";
const OAUTH_STATE_COOKIE = "memo_oauth_state";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days

export function getAllowedEmail(): string {
  return (process.env.ALLOWED_EMAIL || "mt.micheletorre@gmail.com").trim().toLowerCase();
}

function getSecretKey(): Uint8Array {
  const secret = process.env.AUTH_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("AUTH_SECRET environment variable is required in production.");
    }
    return new TextEncoder().encode("memo-mt-local-dev-secret-change-in-prod");
  }
  return new TextEncoder().encode(secret);
}

export async function createSessionToken(user: SessionUser): Promise<string> {
  return new SignJWT({
    email: user.email,
    name: user.name,
    picture: user.picture ?? "",
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .sign(getSecretKey());
}

export async function verifySessionToken(token: string): Promise<SessionUser | null> {
  try {
    const { payload } = await jwtVerify(token, getSecretKey());
    const email = typeof payload.email === "string" ? payload.email : "";
    const name = typeof payload.name === "string" ? payload.name : email;
    const picture = typeof payload.picture === "string" ? payload.picture : undefined;
    if (!email || email.toLowerCase() !== getAllowedEmail()) {
      return null;
    }
    return { email, name, picture: picture || undefined };
  } catch {
    return null;
  }
}

export async function getSession(): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return verifySessionToken(token);
}

export async function setSessionCookie(user: SessionUser): Promise<void> {
  const token = await createSessionToken(user);
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE);
}

export async function setOAuthStateCookie(state: string): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(OAUTH_STATE_COOKIE, state, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 10,
  });
}

export async function consumeOAuthStateCookie(): Promise<string | null> {
  const cookieStore = await cookies();
  const val = cookieStore.get(OAUTH_STATE_COOKIE)?.value ?? null;
  if (val) {
    cookieStore.delete(OAUTH_STATE_COOKIE);
  }
  return val;
}

export function signReminderToken(reminderId: string): string {
  const key = getSecretKey();
  return crypto
    .createHmac("sha256", key)
    .update(`complete:${reminderId}`)
    .digest("hex");
}

export function verifyReminderToken(reminderId: string, token: string): boolean {
  if (!token || !/^[a-f0-9]{64}$/i.test(token)) return false;
  const expected = signReminderToken(reminderId);
  return crypto.timingSafeEqual(
    Buffer.from(expected, "hex"),
    Buffer.from(token.toLowerCase(), "hex")
  );
}
