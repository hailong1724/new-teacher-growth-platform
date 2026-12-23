export interface DownloadSheetSpec {
  name: string;
  rows: Array<object>;
  headers?: string[];
}

/**
 * 通过服务端 exceljs 接口安全生成并下载 .xlsx 文件（不在浏览器端打包 exceljs 或 xlsx）。
 */
export async function downloadSheetsAsXlsx(
  filename: string,
  sheets: DownloadSheetSpec[],
  options?: { isTemplate?: boolean }
): Promise<void> {
  const safeName = filename.endsWith(".xlsx") ? filename : `${filename}.xlsx`;
  const res = await fetch("/api/export/xlsx", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ filename: safeName, sheets, isTemplate: options?.isTemplate === true }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new Error(data?.error || "生成表格文件失败，请稍后重试。");
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = safeName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
