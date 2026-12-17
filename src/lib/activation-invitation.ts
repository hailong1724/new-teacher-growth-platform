// Use the server-issued deadline at both entry points. Copying or forwarding
// later never moves the deadline and the browser's local timezone is irrelevant.
const beijing = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});

export function activationDeadline(expiresAt: number) {
  return beijing.format(expiresAt) + "（北京时间）";
}

export function activationInvitation(
  activation: { name: string; username: string; code: string; expiresAt: number }, origin: string
) {
  return [
    `${activation.name}老师你好，欢迎加入！`,
    `请打开 ${origin}/login，选择「新师首次激活或重置密码」。`,
    `登录账号：${activation.username}`,
    `一次性激活码：${activation.code}`,
    `请在 ${activationDeadline(activation.expiresAt)} 前设置个人密码。`,
    "激活码仅限本人使用一次，请勿转发。重新生成后旧码立即失效。",
  ].join("\n");
}
