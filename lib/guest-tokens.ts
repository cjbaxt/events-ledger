// GUEST_TOKEN may hold several comma-separated tokens, one per guest.
export function isValidGuestToken(token: string | null | undefined): boolean {
  if (!token) return false;
  const valid = (process.env.GUEST_TOKEN ?? "").split(",").map((t) => t.trim()).filter(Boolean);
  return valid.includes(token);
}
