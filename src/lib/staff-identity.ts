import { createHash, createPublicKey, type KeyObject } from "node:crypto";
import { ROLES } from "./domain";

// Next 15.5.29 随附的 Auth0 jsonwebtoken。升级 Next 时先重跑 staff-identity 的验签和构建测试。
// 这里只用固定公钥做离线验证；不访问凭证中的地址，也不把凭证、主体或验签错误交给客户端。
type Verifier = {
  verify(value: string, key: KeyObject, options: object): {
    header: Record<string, unknown>; payload: Record<string, unknown>;
  };
};

type Trust = { issuer: string; audience: string; key: KeyObject; jwt: Verifier };
export type StaffGateway =
  | { mode: "off" | "incomplete" }
  | { mode: "prepare" | "verified"; trust: Trust };

function exactText(v: unknown): v is string {
  return typeof v === "string" && v.length > 0 && v.length <= 512 &&
    v.trim() === v && !/[\u0000-\u001f\u007f]/.test(v);
}

// 未设置新模式时保留原有入口；显式选择后即使配置错误也绝不退回旧式姓名、工号或邮箱匹配。
export function staffGateway(env: NodeJS.ProcessEnv = process.env): StaffGateway {
  const { STAFF_IDENTITY_MODE: mode, STAFF_IDENTITY_ISSUER: issuer,
    STAFF_IDENTITY_AUDIENCE: audience, STAFF_IDENTITY_PUBLIC_KEY: pem } = env;
  if (mode === undefined) return { mode: "off" };
  const unavailable = { mode: "incomplete" } as const;
  if (!((mode === "prepare" && env.SSO_ENABLED === "false") ||
        (mode === "verified" && env.SSO_ENABLED === "true")) ||
      !exactText(issuer) || !exactText(audience) || !pem) return unavailable;
  // 当前锁定的 Next 验证器依赖 Node 22 的运行时。其他版本只关闭可选的公司认证，
  // 不得让不兼容的模块在原密码登录、会话恢复或构建时被提前加载。
  if (!process.versions.node.startsWith("22.")) return unavailable;
  try {
    const url = new URL(issuer);
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash ||
        !/^-----BEGIN PUBLIC KEY-----[a-zA-Z0-9+/=\r\n]+-----END PUBLIC KEY-----$/.test(pem.trim())) return unavailable;
    const key = createPublicKey(pem);
    if (key.asymmetricKeyType !== "rsa" || (key.asymmetricKeyDetails?.modulusLength ?? 0) < 2048) return unavailable;
    const jwt: Verifier = require("next/dist/compiled/jsonwebtoken/index.js");
    if (typeof jwt.verify !== "function") return unavailable;
    return { mode, trust: { issuer, audience, key, jwt } };
  } catch {
    return unavailable;
  }
}

export function verifiedStaffIdentity(gateway: StaffGateway, value: unknown, purpose: "bind" | "login",
                                      now = Math.floor(Date.now() / 1000)) {
  if (!("trust" in gateway) || (purpose === "login" && gateway.mode !== "verified") ||
      typeof value !== "string" || !value || value.length > 8192) return null;
  const { issuer, audience, key, jwt } = gateway.trust;
  try {
    const { header, payload } = jwt.verify(value, key, {
      algorithms: ["RS256"], issuer, audience, complete: true, clockTimestamp: now, maxAge: 300,
    });
    const { iss, aud, sub, iat, exp, employee_code: code } = payload;
    if (header.typ !== "kt-staff-" + purpose + "+jwt" || header.alg !== "RS256" || header.crit !== undefined ||
        iss !== issuer || aud !== audience || !exactText(sub) || !exactText(code) ||
        typeof iat !== "number" || !Number.isSafeInteger(iat) || iat > now ||
        typeof exp !== "number" || !Number.isSafeInteger(exp) || exp <= now || exp - iat > 300) return null;
    return { digest: createHash("sha256").update(JSON.stringify([iss, sub])).digest("hex"), code, iat };
  } catch {
    return null;
  }
}

export type StaffAccount = {
  id: string; role: string; rolesJson: string; isActive: boolean;
  teacherProfileId: string | null; employeeCode: string;
};

// 工号只核对公司凭证与管理员选择是否一致，不作为登录匹配键。档案混用、身份不明先核实。
export function eligibleStaff(account: StaffAccount) {
  if (!account.isActive || account.teacherProfileId !== null || !exactText(account.employeeCode)) return false;
  try {
    const roles = JSON.parse(account.rolesJson) as unknown;
    return Array.isArray(roles) && (!roles.length || roles.includes(account.role)) &&
      [account.role, ...roles].every(role =>
        typeof role === "string" && role !== "new_teacher" && Object.hasOwn(ROLES, role));
  } catch {
    return false;
  }
}
