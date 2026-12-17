export function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret?.trim()) {
    throw new Error("Missing JWT_SECRET in server/.env");
  }
  return secret;
}
