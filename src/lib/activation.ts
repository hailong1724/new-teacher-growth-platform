import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

// 非 scrypt 格式，不能作为登录密码。激活后原子替换为个人密码哈希。
export const pendingActivation = "activation:pending";
const digest = (value:string) => createHash("sha256").update(value).digest("hex");
export function retiredPassword(value:string) {
  return digest(value)==="0534fcc717ebf6feaa95387adf16ef500786eea7d65810d84e946a29d1fe9fd1";
}

export function issueActivation(userId:string, now=Date.now()) {
  const code=randomBytes(24).toString("base64url");
  const expiresAt=now+24*60*60*1000;
  const stored="activation:"+expiresAt+":"+digest(userId+":"+expiresAt+":"+code);
  return {code, expiresAt, stored};
}

export function validActivation(userId:string, stored:string, code:string, now=Date.now()) {
  if (!/^[A-Za-z0-9_-]{32}$/.test(code)) return false;
  const match=/^activation:(\d{13}):([0-9a-f]{64})$/.exec(stored);
  if (!match || Number(match[1])<=now) return false;
  const calculated=digest(userId+":"+match[1]+":"+code);
  return timingSafeEqual(Buffer.from(match[2],"hex"),Buffer.from(calculated,"hex"));
}
