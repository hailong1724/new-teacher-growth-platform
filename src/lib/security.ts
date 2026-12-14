import crypto from "node:crypto";

const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7; // 7 days

function getSessionSecret(): string {
  return process.env.SESSION_SECRET || "ntgp-dev-session-secret-change-me";
}

/**
 * 使用随机盐 + scrypt 对密码进行不可逆哈希。
 */
export function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(plain, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

/**
 * 校验 scrypt 哈希密码；拒绝空串或未哈希明文，防止弱凭据绕过。
 */
export function verifyPassword(plain: string, stored: string): boolean {
  if (!plain || !stored || !stored.startsWith("scrypt$")) return false;
  const parts = stored.split("$");
  if (parts.length !== 3) return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(plain, salt, 64);
    const expectedBuf = Buffer.from(expectedHex, "hex");
    if (derived.length !== expectedBuf.length) return false;
    return crypto.timingSafeEqual(derived, expectedBuf);
  } catch {
    return false;
  }
}

/**
 * 生成带 HMAC-SHA256 签名与过期时间戳的 Session Token。
 */
export function credentialTag(stored:string) {
  return crypto.createHmac("sha256",getSessionSecret()).update("credential:"+stored).digest("base64url");
}

export function signSessionToken(userId: string, tag?:string): string {
  const exp = Math.floor(Date.now() / 1000) + SESSION_MAX_AGE_SECONDS;
  const payload = Buffer.from(JSON.stringify({ uid: userId, exp, tag }), "utf8").toString(
    "base64url"
  );
  const sig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

/**
 * 验签并解析 Session Token；伪造或过期均返回 null。
 */
export function verifySessionToken(token?: string | null): { uid: string; tag?:string } | null {
  if (!token || !token.includes(".")) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  try {
    const expectedSig = crypto
      .createHmac("sha256", getSessionSecret())
      .update(payload)
      .digest("base64url");
    const sigBuf = Buffer.from(sig, "utf8");
    const expectedBuf = Buffer.from(expectedSig, "utf8");
    if (sigBuf.length !== expectedBuf.length) return null;
    if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

    const decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      uid?: unknown;
      tag?: unknown;
      exp?: unknown;
    };
    if (typeof decoded.uid !== "string" || !decoded.uid) return null;
    if (typeof decoded.exp !== "number" || decoded.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return { uid: decoded.uid, tag:typeof decoded.tag==="string"?decoded.tag:undefined };
  } catch {
    return null;
  }
}
