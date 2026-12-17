// 去掉空白（包括空白盲文）、零宽字符与控制符；单独的组合标记不算可见回复。
function replyText(value: string) {
  return value.replace(/[\s\p{Default_Ignorable_Code_Point}\p{C}\u2800]/gu, "");
}
export function hasTeacherReply(value: unknown): value is string {
  return typeof value === "string" && /[^\p{M}]/u.test(replyText(value));
}

type Ticket = { status: string; replyToTeacher: string };
export function isAnsweredClosure(t: Ticket) {
  return t.status === "已解决" && hasTeacherReply(t.replyToTeacher);
}

export function ticketStatusLabel(t: Ticket) {
  return t.status === "已解决" && !isAnsweredClosure(t) ? "等待回复" : t.status;
}

// 原单使用 content 追加新师补充。只将已经公开给本人的回复移入同一段对话，
// 不拼接姓名、内部备注或其他工单。历史文字永远不能充当本轮回复。
const prior = "\n\n【支持团队此前回复】\n";
const continued = "\n【继续跟进】";
export function keepReply(t: { content: string; replyToTeacher: string }) {
  if (!hasTeacherReply(t.replyToTeacher)) return t.content;
  const quoted = t.replyToTeacher.trim().split(/\r?\n/).map(line => "› " + line).join("\n");
  return t.content + prior + quoted + continued;
}

// 只用于拒绝重放最近一次旧回复，不能从新师填写的正文提取或认定新回复。
export function repeatsPriorReply(content: string, reply: string) {
  const start = content.lastIndexOf(prior);
  if (start < 0 || !hasTeacherReply(reply)) return false;
  const end = content.indexOf(continued, start + prior.length);
  if (end < 0) return false;
  const previous = content.slice(start + prior.length, end).replace(/^› /gm, "");
  return replyText(previous) === replyText(reply);
}

// 允许直属导师或项目主管查看原求助时，也不得透出仅给本人的回复历史。
export function sharedRequest(content: string) {
  return content.split(prior, 1)[0].split(supplement, 1)[0].split(/\n\d{4}-\d{2}-\d{2} 新师(?:补充：|申请继续协助。)/u, 1)[0];
}


// Shared by the browser and API: equivalent drafts serialize to the same attempt payload.
export function supportRequestPayload(input: {
  category?: unknown; content?: unknown; hideFromMentor?: unknown; isAnonymous?: unknown;
}) {
  return {
    category: String(input.category || "其他困惑").trim(),
    content: String(input.content || "").trim(),
    hideFromMentor: input.hideFromMentor !== false,
    isAnonymous: Boolean(input.isAnonymous),
  };
}
export function supportRequestFingerprint(input: Parameters<typeof supportRequestPayload>[0]) {
  const {category,content,hideFromMentor,isAnonymous}=supportRequestPayload(input);
  return JSON.stringify([category,content,hideFromMentor,isAnonymous]);
}

type SupportTicketTaskState = "needs_reply" | "answered" | "closed";
export function supportTicketTaskState(t: Ticket): SupportTicketTaskState {
  return isAnsweredClosure(t) ? "closed" : hasTeacherReply(t.replyToTeacher) ? "answered" : "needs_reply";
}

export function supportDeskHref(id?: string) {
  return id ? `/support?ticket=${encodeURIComponent(id)}` : "/support";
}
export function teacherSupportHref(id?: string) {
  return id ? `/my-growth?ticket=${encodeURIComponent(id)}` : "/my-growth";
}

const supplement = "\n\n【新师补充】\n";
export function appendSupportSupplement(t: {content:string; replyToTeacher:string}, note:string) {
  // Quote user-supplied lines so the dialogue's structural separators cannot be mistaken for a note.
  return keepReply(t) + supplement + note.split(/\r?\n/).map(line => "› " + line).join("\n");
}

export function hasSupportSupplement(content: string) {
  return content.includes(supplement);
}

export function teacherTicketView(t: {
  id:string; teacherId:string; category:string; content:string; hideFromMentor:boolean; isAnonymous:boolean;
  status:string; replyToTeacher:string; resolvedAt:string|null; createdAt:Date; updatedAt:Date;
}) {
  const {id,teacherId,category,content,hideFromMentor,isAnonymous,status,replyToTeacher,resolvedAt,createdAt,updatedAt}=t;
  return {id,teacherId,category,content,hideFromMentor,isAnonymous,status,replyToTeacher,resolvedAt,createdAt,updatedAt,
    handlerName:"",handlerNote:""};
}


export function nextSupportTicketVersion(version:Date) {
  return new Date(Math.max(Date.now(),version.getTime()+1));
}
