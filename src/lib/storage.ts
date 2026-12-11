import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

const MAX_PDF_BYTES = 20 * 1024 * 1024; // 20 MB

export type StorageDriver = "local" | "cos";

export function getStorageDriver(): StorageDriver {
  return process.env.STORAGE_PROVIDER === "cos" ? "cos" : "local";
}

function getLocalStorageRoot(): string {
  const configured = process.env.STORAGE_LOCAL_DIR;
  if (configured && configured.trim()) {
    return path.resolve(configured.trim());
  }
  return path.join(process.cwd(), "data", "uploads");
}

function sanitizeScope(scope: string): string {
  const cleaned = scope.replace(/[^a-zA-Z0-9_-]/g, "");
  return cleaned || "draft";
}

export function validatePdfBuffer(buffer: Buffer, originalName: string): string | null {
  if (!originalName.toLowerCase().endsWith(".pdf")) {
    return "仅支持上传 .pdf 格式文件";
  }
  if (buffer.length === 0) {
    return "上传的 PDF 文件为空";
  }
  if (buffer.length > MAX_PDF_BYTES) {
    return "PDF 文件大小不能超过 20MB";
  }
  const header = buffer.subarray(0, 5).toString("ascii");
  if (header !== "%PDF-") {
    return "文件内容不是合法的 PDF 文档（缺少 %PDF- 文件头）";
  }
  return null;
}

export async function savePdfFile(params: {
  buffer: Buffer;
  originalName: string;
  teacherId?: string;
  kind: "gpi" | "interview";
}): Promise<{ key: string; name: string; size: number }> {
  const driver = getStorageDriver();
  if (driver === "cos") {
    if (!process.env.COS_BUCKET || !process.env.COS_REGION) {
      throw new Error("COS 存储驱动已启用但未配置 COS_BUCKET / COS_REGION");
    }
    // 预留 COS 扩展口；若未注入 COS SDK 暂不支持直接写入
    throw new Error("COS 对象存储驱动需安装 cos-nodejs-sdk-v5 并配置环境变量后启用");
  }

  const root = getLocalStorageRoot();
  const scope = sanitizeScope(params.teacherId || "staging");
  const rand = crypto.randomBytes(6).toString("hex");
  const key = `teachers/${scope}/${params.kind}-${Date.now()}-${rand}.pdf`;
  const targetPath = path.resolve(root, key);

  if (!targetPath.startsWith(root + path.sep)) {
    throw new Error("非法的存储路径");
  }

  await fs.mkdir(path.dirname(targetPath), { recursive: true });
  await fs.writeFile(targetPath, params.buffer);

  return {
    key,
    name: path.basename(params.originalName),
    size: params.buffer.length,
  };
}

export async function readPdfFile(key: string): Promise<Buffer | null> {
  if (!key || key.includes("..")) return null;
  if (getStorageDriver() === "cos") {
    return null;
  }
  const root = getLocalStorageRoot();
  const targetPath = path.resolve(root, key);
  if (!targetPath.startsWith(root + path.sep)) {
    return null;
  }
  try {
    return await fs.readFile(targetPath);
  } catch {
    return null;
  }
}
