import { generateKeyPairSync, type KeyObject } from "node:crypto";
import { staffGateway } from "../src/lib/staff-identity";

// 仅在进程内生成一次性签名样例；不读取系统配置、员工凭据，也不请求网关。
export function fixture() {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const env: NodeJS.ProcessEnv = {
    NODE_ENV: "test",
    STAFF_IDENTITY_ISSUER: "https://test.invalid/company",
    STAFF_IDENTITY_AUDIENCE: "kt-test",
    STAFF_IDENTITY_PUBLIC_KEY: publicKey.export({ type: "spki", format: "pem" }).toString(),
    STAFF_IDENTITY_MODE: "verified",
    SSO_ENABLED: "true",
  };
  const now = Math.floor(Date.now() / 1000);
  function proof(purpose: "login" | "bind", claims: object = {}) {
    const jwt: { sign(claims: object, key: KeyObject, options: object): string } =
      require("next/dist/compiled/jsonwebtoken/index.js");
    return jwt.sign({
      iss: env.STAFF_IDENTITY_ISSUER, aud: env.STAFF_IDENTITY_AUDIENCE, sub: "subject-fixture",
      employee_code: "E01", iat: now, exp: now + 240, ...claims,
    }, privateKey, { algorithm: "RS256", header: { typ: "kt-staff-" + purpose + "+jwt" } });
  }
  return {
    proof, env, now, verified: staffGateway(env),
    prepare: staffGateway({ ...env, STAFF_IDENTITY_MODE: "prepare", SSO_ENABLED: "false" }),
  };
}
