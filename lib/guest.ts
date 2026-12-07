import { type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { isValidGuestToken } from "./guest-tokens";

const COOKIE = "guest_session";

export function isGuestRequest(req: NextRequest): boolean {
  return isValidGuestToken(req.cookies.get(COOKIE)?.value);
}

export async function isGuestServer(): Promise<boolean> {
  const store = await cookies();
  return isValidGuestToken(store.get(COOKIE)?.value);
}

export function guestDenied() {
  return Response.json({ error: "Read-only guest access" }, { status: 403 });
}
