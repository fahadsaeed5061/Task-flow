export function cleanText(value) {
  return typeof value === "string" ? value.trim() : "";
}

export function validateEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}
