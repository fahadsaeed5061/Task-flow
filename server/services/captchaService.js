import { randomBytes, randomInt } from "node:crypto";

const CAPTCHA_TTL_MS = 5 * 60 * 1000;
const challenges = new Map();

function removeExpiredChallenges() {
  const now = Date.now();
  for (const [token, challenge] of challenges) {
    if (challenge.expiresAt <= now) challenges.delete(token);
  }
}

export function createCaptcha() {
  removeExpiredChallenges();

  let left = randomInt(1, 10);
  let right = randomInt(1, 10);
  const isAddition = randomInt(0, 2) === 0;
  if (!isAddition && left < right) {
    const previousLeft = left;
    left = right;
    right = previousLeft;
  }

  const answer = isAddition ? left + right : left - right;
  const token = randomBytes(32).toString("hex");
  challenges.set(token, { answer, expiresAt: Date.now() + CAPTCHA_TTL_MS });

  return {
    token,
    question: `${left} ${isAddition ? "+" : "-"} ${right} = ?`,
  };
}

export function consumeCaptcha(token, submittedAnswer) {
  if (typeof token !== "string") return false;

  const challenge = challenges.get(token);
  if (!challenge) return false;
  challenges.delete(token);

  if (
    challenge.expiresAt <= Date.now() ||
    typeof submittedAnswer !== "string" ||
    !/^\d{1,2}$/.test(submittedAnswer.trim())
  ) {
    return false;
  }

  return Number(submittedAnswer.trim()) === challenge.answer;
}
