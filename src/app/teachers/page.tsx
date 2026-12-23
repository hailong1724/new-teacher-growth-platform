"use client";
import { RecordQuality } from "@/components/RecordQuality";
import {majorTypes,schoolTypes} from "@/lib/hire-background";

import { useListPosition, useVisit } from "@/components/dashboard/ListVisit";
import { useBoardFilter } from "@/components/dashboard/useBoardFilter";
import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Plus,
  Search,
  Filter,
  ChevronRight,
  AlertTriangle,
  CheckCircle2,
  Sparkles,
  FileSearch,
  Upload,
  Download,
  X,
} from "lucide-react";
import { downloadSheetsAsXlsx } from "@/lib/excel-download";
import { ContextualImportModal } from "@/components/ContextualImportModal";
import { allowedImportKinds } from "@/lib/rbac";
import {
  CAMPUSES,
  GLOBAL_SCOPE_ROLES,
  PROJECT_LEAD_ROLES,
  PROJECTS,
  STAGES,
  TRAINING_OPS_ROLES,
  getTeacherRiskBadges,
} from "@/lib/domain";
import { CohortBadge, GroupHeader, ProjectBadge, ProjectCohortTags, ScopeFilterBar, useScopedFilters } from "@/components/ui/ScopeBadges";
import { filterCohortsByProject } from "@/lib/cohort-picker";
import { groupByCohort, groupByProject, type CohortGroup } from "@/lib/project-cohort";
import { displayInspectionConclusionLabel, displayRiskBadgeLabel, displayStageLabel } from "@/lib/ui-copy";
import type { StageSummary } from "@/lib/teacher-stage-summary";
import type { CapabilityProfileItem } from "@/components/charts";
import type { QualityInspectionRecordView } from "@/components/teachers/CapabilityInspectionPanel";
import { useAuth } from "@/components/AuthContext";
import { PageWrapper, ModalPortal } from "@/components/ui/MotionPrimitives";
import {
  BentoCard,
  EmptyState,
  SelectField,
  StatusBadge,
} from "@/components/ui/Primitives";

interface TeacherRow {
  bookingBlocked?: boolean;
  id: string;
  candidateCode: string;
  name: string;
  university: string;
  schoolTag: string;
  education: string;
  major: string;
  majorCategory: string;
  graduationYear: number;
  isUngraduated: boolean;
  hasCivilServicePlan: boolean | null;
  targetCampus?: string;
  stage: string;
  project: string;
  classRole: string;
  mentorName: string;
  onboardWeeks: number;
  isExcellent: boolean;
  onboardDate?: string | null;
  cohortId?: string | null;
  cohort?: {
    id?: string;
    name?: string | null;
    mode?: string | null;
    status?: string | null;
    pointsThreshold?: number;
  } | null;
  assessment?: { gpiRiskLevel: string; gpiStressScore: number | null; gpiBaseScore: number | null } | null;
  training?: import("@/lib/preservice-evidence").TrainingEvidence;
  stageSummary?: StageSummary;
  probationReview?: { status: string } | null;
  matchedTrackingBadges?: Array<{ label: string; severity: "high" | "positive" }>;
  capabilityProfile?: CapabilityProfileItem[] | null;
  qualityInspectionRecords?: QualityInspectionRecordView[] | null;
}

interface CohortOption {
  id: string;
  name: string;
  mode?: string | null;
  status: string;
  startDate?: string | null;
  endDate?: string | null;
  projects?: string[] | null;
  businessLine?: string | null;
}

const STAGE_TONE: Record<string, "neutral" | "brand" | "warm" | "success" | "danger"> = {
  待入营: "neutral",
  职前培训中: "brand",
  二培待分班: "warm",
  待总监审批: "brand",
  待人力核验: "brand",
  待校长终审: "brand",
  职前未通过: "neutral",
  待入职: "brand",
  岗前培训中: "brand",
  项目试用期: "brand",
  独立阶段: "success",
  短期离职: "danger",
  常规离职: "neutral",
  试用期未通过: "danger",
};

type ScoredCapability = CapabilityProfileItem & { avgPct: number; sampleCount: number };

function inspectionConclusionTone(label: string): "success" | "warm" | "danger" | "neutral" {
  if (label === "通过") return "success";
  if (label === "待复检") return "warm";
  if (label === "暂未通过") return "danger";
  return "neutral";
}

function latestInspectionSummary(records?: QualityInspectionRecordView[] | null) {
  const valid = (Array.isArray(records) ? records : [])
    .filter(
      (record) =>
        Boolean(record) &&
        record.rowStatus !== "absent" &&
        displayInspectionConclusionLabel(record.conclusion) !== "请假"
    )
    .slice()
    .sort((a, b) =>
      String(b.inspectionDate ?? "").localeCompare(String(a.inspectionDate ?? ""))
    );
  const latestInsp = valid[0] ?? null;
  const conclusionLabel = latestInsp
    ? displayInspectionConclusionLabel(latestInsp.conclusion)
    : "";
  const isPotentialModel = Boolean(
    latestInsp &&
      latestInsp.detailLevel === "full" &&
      conclusionLabel === "通过" &&
      typeof latestInsp.scorePct === "number" &&
      latestInsp.scorePct >= 90
  );
  return { latestInsp, conclusionLabel, isPotentialModel };
}

function capabilityHighlights(profile?: CapabilityProfileItem[] | null) {
  const items = (Array.isArray(profile) ? profile : []).filter(
    (item): item is ScoredCapability =>
      Boolean(item) &&
      typeof item.sampleCount === "number" &&
      item.sampleCount > 0 &&
      typeof item.avgPct === "number" &&
      Number.isFinite(item.avgPct)
  );
  const strength =
    items
      .filter((item) => item.avgPct >= 80)
      .sort((a, b) => b.avgPct - a.avgPct)[0] ?? null;
  const focus =
    items
      .filter((item) => item.avgPct < 80)
      .sort((a, b) => a.avgPct - b.avgPct)[0] ?? null;
  return { strength, focus };
}

function capabilityDisplayName(item: CapabilityProfileItem): string {
  return item.shortLabel || item.label || item.code || "待评估维度";
}

const INITIAL_FORM = {
  name: "",
  gender: "",
  age: "",
  phone: "",
  email: "",
  hometown: "",
  residenceArea: "",
  targetCampus: "",
  university: "",
  schoolTag: "",
  education: "",
  major: "",
  majorCategory: "",
  graduationYear: "",
  certStatus: "",
  channel: "",
  expectedSalary: "",
  hasCivilServicePlan: "",
  priorBackground: "",
  commStyleSummary: "",
  stage: "待入营",
  cohortId: "",
  project: "",
  classRole: "主班",
  gpiPdfName: "",
  gpiPdfKey: "",
  interviewPdfName: "",
  interviewPdfKey: "",
  firstInterviewNotes: "",
  gpiRecommendation: "",
  gpiRiskLevel: "",
  gpiBaseScore: "",
  gpiStressScore: "",
  gpiWillpowerScore: "",
  gpiEmpathyScore: "",
  gpiLearningScore: "",
  gpiRiskDetails: {} as Record<string, number>,
  gpiCompetency: {} as Record<string, number>,
  gpiValues: {} as Record<string, number>,
};

const PAGE_SIZE = 20;

export default function TeachersRosterPage() {
  const { user, can, hasRole } = useAuth();
  const [teachers, setTeachers] = useState<TeacherRow[]>([]);
  const [projects, setProjects] = useState<string[]>([]);
  const [campuses, setCampuses] = useState<string[]>([...CAMPUSES]);
  const [cohorts, setCohorts] = useState<CohortOption[]>([]);
  const [pointsThreshold, setPointsThreshold] = useState(50);
  const visit = useVisit();
  const [stage, setStage] = useBoardFilter<string>("stage", ["全部", ...STAGES], "全部");
  const [riskFilter, setRiskFilter] = useBoardFilter<string>("risk", ["全部", "high", "medium", "positive"], "全部");
  const [search, setSearch] = useState(visit?.filters.appliedQuery ?? "");
  const [page, setPage] = useState(() => {
    const saved = Number(visit?.filters.page);
    return Number.isInteger(saved) && saved >= 1 ? saved : 1;
  });
  const changePage = (nextPage: number) => {
    const valid = Math.max(1, nextPage);
    setPage(valid);
    if (visit) visit.filters.page = String(valid);
  };
  const searchMountedRef = useRef(false);
  const skipSearchDebounceRef = useRef(false);
  const createCode = useRef("");
  const [creating, setCreating] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [uploadingKind, setUploadingKind] = useState<"gpi" | "interview" | null>(null);
  const [uploadErr, setUploadErr] = useState("");
  const [parseTip, setParseTip] = useState("");
  const [createdBanner, setCreatedBanner] = useState("");
  const [form, setForm] = useState(INITIAL_FORM);

  const canCreate = can("manage_teachers");
  const canExportRoster = can("export_reports");
  const [exporting, setExporting] = useState(false);
  const [exportErr, setExportErr] = useState("");
  const showSensitive = can("view_sensitive_gpi");
  const rosterImportKinds = allowedImportKinds(can).filter(
    (k) => k === "candidates" || k === "metrics" || k === "churn"
  );
  const [showImportModal, setShowImportModal] = useState(false);
  const roleInitRef = useRef(false);

  const latestRequest = useRef(0);
  const [listState, setListState] = useState<"loading" | "ready" | "denied" | "failed">("loading");
  useListPosition(listState === "ready");
  const load = (queryOverride?: string) => {
    const q = queryOverride !== undefined ? queryOverride : search;
    const request = ++latestRequest.current;
    setListState("loading");
    const params = new URLSearchParams();
    if (stage !== "全部") params.set("stage", stage);
    if (q.trim()) params.set("q", q.trim());
    fetch(`/api/teachers?${params.toString()}`)
      .then(async (res) => {
        if (request !== latestRequest.current) return;
        if (res.status === 401 || res.status === 403) {
          setListState("denied");
          return;
        }
        if (!res.ok) throw new Error("directory");
        const payload = await res.json();
        if (!Array.isArray(payload.teachers)) throw new Error("directory");
        if (request === latestRequest.current) {
          if (visit) visit.filters.appliedQuery = q;
          setTeachers(payload.teachers);
          setListState("ready");
        }
      })
      .catch(() => {
        if (request === latestRequest.current) setListState("failed");
      });
  };

  useEffect(() => {
    fetch("/api/config")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d) return;
        setProjects(Array.isArray(d.projects) && d.projects.length > 0 ? d.projects : [...PROJECTS]);
        if (Array.isArray(d.campuses) && d.campuses.length > 0) {
          setCampuses(d.campuses);
        }
        if (Array.isArray(d.cohorts)) {
          setCohorts(d.cohorts);
        }
        if (typeof d.config?.pointsThreshold === "number") {
          setPointsThreshold(d.config.pointsThreshold);
        }
      })
      .catch(() => { /* Keep built-in filter defaults if optional settings are unavailable. */ });
  }, []);

  useEffect(() => {
    if (!user || roleInitRef.current) return;
    roleInitRef.current = true;
    if (visit?.position) return;
    const sp = new URLSearchParams(window.location.search);
    if (sp.get("action") === "new" && canCreate) {
      setShowAdd(true);
    }
    const urlStage = sp.get("stage");
    if (urlStage && (urlStage === "全部" || (STAGES as readonly string[]).includes(urlStage))) {
      setStage(urlStage);
      return;
    }
    if (
      !(sp.get("cohortId") && sp.get("stage") === "全部") &&
      hasRole("trainer", ...TRAINING_OPS_ROLES) &&
      !hasRole(...GLOBAL_SCOPE_ROLES, ...PROJECT_LEAD_ROLES)
    ) {
      setStage("职前培训中");
    }
  }, [user, canCreate, hasRole, visit]);

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage]);

  useEffect(() => {
    if (!searchMountedRef.current) {
      searchMountedRef.current = true;
      return;
    }
    if (skipSearchDebounceRef.current) {
      skipSearchDebounceRef.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      load(search);
    }, 300);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const handleUploadAndParseGpi = async (file?: File) => {
    if (!file) return;
    setUploadErr("");
    setParseTip("");
    setUploadingKind("gpi");
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/files/parse-gpi", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        setUploadErr(data.error || "GPI PDF 上传与解析失败");
        return;
      }
      const p = data.parsed || {};
      setForm((prev) => ({
        ...prev,
        gpiPdfName: data.stored?.name || file.name,
        gpiPdfKey: data.stored?.key || "",
        gpiRecommendation: p.recommendation || "",
        gpiRiskLevel: p.riskLevel || "",
        gpiBaseScore: p.baseScore != null ? String(p.baseScore) : "",
        gpiStressScore: p.stressScore != null ? String(p.stressScore) : "",
        gpiWillpowerScore:
          p.willpowerScore != null ? String(p.willpowerScore) : "",
        gpiEmpathyScore:
          p.empathyScore != null ? String(p.empathyScore) : "",
        gpiLearningScore:
          p.learningScore != null ? String(p.learningScore) : "",
        gpiRiskDetails: p.riskDetails || {},
        gpiCompetency: p.competency || {},
        gpiValues: p.values || {},
      }));
      if (data.matchedCount > 0) {
        setParseTip(`已存储原件并自动解析回填 ${data.matchedCount} 项北森 GPI 指标`);
      } else {
        setParseTip(data.warnings?.[0] || "已存储原件，未识别到文本指标，请手动填写关键分");
      }
    } finally {
      setUploadingKind(null);
    }
  };

  const handleUploadInterviewPdf = async (file?: File) => {
    if (!file) return;
    setUploadErr("");
    setUploadingKind("interview");
    try {
      const fd = new FormData();
      fd.append("kind", "interview");
      fd.append("file", file);
      const res = await fetch("/api/files/upload", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        setUploadErr(data.error || "PDF 上传失败");
        return;
      }
      setForm((prev) => ({
        ...prev,
        interviewPdfName: data.name,
        interviewPdfKey: data.key,
      }));
    } finally {
      setUploadingKind(null);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creating || uploadingKind || !form.name.trim()) return;
    // Keep the same identifier on a retry after a lost response.
    if (!createCode.current) {
      const bytes = crypto.getRandomValues(new Uint8Array(12));
      createCode.current = "C" + Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
    }
    setCreating(true);
    setUploadErr("");
    try {
      const res = await fetch("/api/teachers", {
        method: "POST", signal: AbortSignal.timeout(20000),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({...form, candidateCode:createCode.current}),
      });
      const data = await res.json();
      if (!res.ok) {
        setUploadErr(data.error || "新建候选人失败");
        return;
      }
      setShowAdd(false);
      setUploadErr("");
      setParseTip("");
      if (data.autoAccount?.created) {
        setCreatedBanner(
          `已为 ${form.name} 建档并自动开通新师账号：${data.autoAccount.username}。本地设密请联系账号管理员领取个人激活码。`
        );
      } else {
        setCreatedBanner(`已新建候选人档案：${form.name}（${form.stage}）`);
      }
      createCode.current = "";
      setForm(INITIAL_FORM);
      load();
    } catch {
      setUploadErr("没有收到建档结果，输入内容已保留。请先核对档案，确认未建档后再试。");
    } finally {
      setCreating(false);
    }
  };

  const isScopedSupervisor =
    hasRole(...PROJECT_LEAD_ROLES) &&
    !hasRole(...GLOBAL_SCOPE_ROLES, ...TRAINING_OPS_ROLES, "mentor_supervisor", "trainer");
  const scopedProjects =
    user?.projects && user.projects.length > 0 ? user.projects : user?.project ? [user.project] : [];
  const projectFilterOptions = isScopedSupervisor ? scopedProjects : projects;

  const { project, setProject, cohortId, setCohortId, groupBy, setGroupBy, resetScope } = useScopedFilters({
    userId: user?.id,
    allowedProjects: projectFilterOptions,
    visitFilters: visit?.filters,
    availableCohortIds: cohorts.map((c) => c.id),
    syncCohort: true,
    allowUnassignedCohort: true,
    allProjectValue: "全部",
    allCohortValue: "全部",
  });

  // 切顶层项目空间后，若当前批次属于其他项目专班则温和切回全部批次
  useEffect(() => {
    if (cohortId === "全部" || cohortId === "未分批次" || cohorts.length === 0) return;
    const hit = cohorts.find((c) => c.id === cohortId);
    if (hit && filterCohortsByProject([hit], project).length === 0) {
      setCohortId("全部");
    }
  }, [project, cohortId, cohorts, setCohortId]);

  // 服务端已按权限、阶段和搜索词筛选。先统计各项目人数，再应用项目选择。
  const projectCounts = Object.fromEntries(projectFilterOptions.map((p) => [p, 0]));
  const filteredTeachers = teachers.flatMap((t) => {
    if (cohortId !== "全部" && (cohortId === "未分批次" ? t.cohortId : t.cohortId !== cohortId)) return [];
    const risks = getTeacherRiskBadges(t, user?.roles, showSensitive, pointsThreshold);
    if (showSensitive && riskFilter !== "全部" && !risks.some((r) => r.severity === riskFilter)) return [];
    projectCounts[t.project] = (projectCounts[t.project] ?? 0) + 1;
    return project === "全部" || t.project === project ? [{ ...t, risks }] : [];
  });
  const allGroups: CohortGroup<(typeof filteredTeachers)[number]>[] =
    groupBy === "project" ? groupByProject(filteredTeachers, (t) => t.project, projects)
    : groupBy === "cohort" ? groupByCohort(filteredTeachers, (t) => t.cohort)
    : [{ key: "all", label: "", items: filteredTeachers }];
  const orderedTeachers = groupBy === "none" ? filteredTeachers : allGroups.flatMap((g) => g.items);
  const totalPages = Math.max(1, Math.ceil(orderedTeachers.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedTeachers = orderedTeachers.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const pagedIdSet = new Set(pagedTeachers.map((t) => t.id));
  const groups: Array<CohortGroup<(typeof filteredTeachers)[number]> & { totalCount: number }> =
    groupBy === "none"
      ? [{ key: "all", label: "", items: pagedTeachers, totalCount: orderedTeachers.length }]
      : allGroups
          .map((g) => ({
            ...g,
            items: g.items.filter((t) => pagedIdSet.has(t.id)),
            totalCount: g.items.length,
          }))
          .filter((g) => g.items.length > 0);

  const filterKeyRef = useRef(`${search}|${stage}|${riskFilter}|${project}|${cohortId}|${groupBy}`);
  useEffect(() => {
    const nextKey = `${search}|${stage}|${riskFilter}|${project}|${cohortId}|${groupBy}`;
    if (filterKeyRef.current === nextKey) return;
    filterKeyRef.current = nextKey;
    changePage(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, stage, riskFilter, project, cohortId, groupBy]);

  useEffect(() => {
    if (listState === "ready" && page > totalPages) changePage(totalPages);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listState, page, totalPages]);

  const extraFiltered =
    stage !== "全部" ||
    (showSensitive && riskFilter !== "全部") ||
    search.trim() !== "" ||
    groupBy !== "none";

  const handleResetAll = () => {
    const wasAllStage = stage === "全部";
    if (search !== "") skipSearchDebounceRef.current = true;
    setStage("全部");
    setRiskFilter("全部");
    setSearch("");
    resetScope();
    setCohortId("全部");
    setGroupBy("none");
    changePage(1);
    if (visit) visit.filters.appliedQuery = "";
    if (wasAllStage) load("");
  };

  const handleExportRoster = async () => {
    if (!canExportRoster || exporting || filteredTeachers.length === 0) return;
    setExporting(true);
    setExportErr("");
    try {
      const auditRes = await fetch("/api/audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "export_teachers",
          targetId: cohortId,
          targetName: "新师档案库",
          detail: `导出当前筛选新师名单（项目：${project}，阶段：${stage}，共 ${filteredTeachers.length} 人）`,
        }),
      });
      if (!auditRes.ok) {
        const auditData = await auditRes.json().catch(() => null);
        setExportErr(auditData?.error || "记录导出审计失败，已取消导出");
        return;
      }
      const rows = filteredTeachers.map((t) => {
        const { conclusionLabel } = latestInspectionSummary(t.qualityInspectionRecords);
        const { focus } = capabilityHighlights(t.capabilityProfile);
        return {
          档案编号: t.candidateCode,
          姓名: t.name,
          所属项目: t.project,
          职前批次: t.cohort?.name || "未分批次",
          当前阶段: t.bookingBlocked ? "录用待核实" : displayStageLabel(t.stage),
          定岗: t.classRole || "-",
          意向校区: t.targetCampus || "-",
          带教导师: t.mentorName || "待分配",
          毕业院校: t.university || "-",
          学历: t.education || "-",
          专业: t.major || "-",
          毕业年份: t.graduationYear || "",
          职前积分: t.stageSummary?.preservice?.points ?? t.training?.points ?? "",
          学科功底测: t.training?.subject ?? "",
          最新课检结论: conclusionLabel || "暂未课检",
          待提升能力: focus ? capabilityDisplayName(focus) : "—",
        };
      });
      await downloadSheetsAsXlsx(`新师档案_${new Date().toISOString().slice(0, 10)}.xlsx`, [
        { name: "新师档案", rows },
      ]);
    } catch {
      setExportErr("网络请求失败，导出已取消");
    } finally {
      setExporting(false);
    }
  };

  return (
    <PageWrapper className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-(--page-text) tracking-tight">
            新师档案库
          </h1>
          <p className="text-xs text-secondary mt-1">
            由职前培训、岗前培训与导师带教自动汇总，无需重复填报，点姓名看档案。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {rosterImportKinds.length > 0 && (
            <button
              type="button"
              onClick={() => setShowImportModal(true)}
              className="btn-secondary px-4 py-2.5 rounded-xl text-sm font-semibold whitespace-nowrap"
            >
              <Upload className="w-4 h-4" /> 批量导入
            </button>
          )}
          {canExportRoster && (
            <button
              type="button"
              onClick={handleExportRoster}
              disabled={listState !== "ready" || exporting || filteredTeachers.length === 0}
              title={filteredTeachers.length === 0 ? "当前筛选没有可导出的记录" : "导出当前筛选下的全部新师档案"}
              className="btn-secondary px-4 py-2.5 rounded-xl text-sm font-semibold flex items-center gap-2 cursor-pointer whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Download className="w-4 h-4" /> {exporting ? "导出中..." : "导出当前名单"}
            </button>
          )}
          {canCreate && (
            <button
              onClick={() => {
                setUploadErr("");
                setParseTip("");
                setShowAdd(true);
              }}
              className="btn-secondary px-4 py-2.5 rounded-xl text-sm font-semibold flex items-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" /> 新建候选人档案
            </button>
          )}
        </div>
      </div>

      <RecordQuality roster project={project} revision={teachers.length}/>

      {exportErr && (
        <div role="alert" className="surface-danger-soft p-3 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2">
          <span>{exportErr}</span>
          <button
            type="button"
            onClick={() => setExportErr("")}
            className="hover:underline cursor-pointer shrink-0"
          >
            关闭
          </button>
        </div>
      )}

      {createdBanner && (
        <div className="surface-growth-soft p-3 rounded-xl border text-xs font-semibold flex items-center justify-between">
          <span>{createdBanner}</span>
          <button
            type="button"
            onClick={() => setCreatedBanner("")}
            className="hover:underline cursor-pointer"
          >
            关闭
          </button>
        </div>
      )}

      <div className="card-surface p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-muted absolute left-3.5 top-2.5" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && load()}
            placeholder="搜索姓名、编号、毕业院校、专业..."
            className="input-refined w-full pl-10 pr-9 py-2 text-sm"
          />
          {search && (
            <button
              type="button"
              aria-label="清空搜索"
              onClick={() => {
                skipSearchDebounceRef.current = true;
                setSearch("");
                changePage(1);
                if (visit) visit.filters.appliedQuery = "";
                load("");
              }}
              className="absolute right-2.5 top-2 grid size-6 place-items-center rounded-full text-muted hover:bg-(--surface-hover) hover:text-(--page-text) cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Filter className="w-4 h-4 text-muted" />
          <SelectField
            aria-label="筛选阶段"
            value={stage}
            onChange={(e) => setStage(e.target.value)}
            className="text-sm !w-auto px-3 py-2"
          >
            <option value="全部">全部阶段</option>
            {STAGES.map((s) => (
              <option key={s} value={s}>{displayStageLabel(s)}</option>
            ))}
          </SelectField>
          {showSensitive && (
            <SelectField
              aria-label="筛选关注提示"
              value={riskFilter}
              onChange={(e) => setRiskFilter(e.target.value)}
              className="text-sm !w-auto px-3 py-2"
            >
              <option value="全部">全部关注提示</option>
              <option value="high">重点关注</option>
              <option value="medium">需关注</option>
              <option value="positive">成长亮点</option>
            </SelectField>
          )}
          <button
            onClick={() => load()}
            className="btn-primary-glow px-4 py-2 rounded-xl text-sm font-semibold cursor-pointer"
          >
            筛选
          </button>
        </div>

        {hasRole("hr_lead", "hr_specialist") && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs pt-1 border-t border-(--border-subtle) w-full">
            <span className="text-secondary font-semibold">HR 常用视角：</span>
            {["全部", "待入营", "职前培训中", "待人力核验", "待校长终审", "待入职", "项目试用期"].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setStage(s)}
                className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer transition-colors ${
                  stage === s
                    ? "bg-(--brand-color) text-white"
                    : "surface-subtle text-secondary hover:bg-(--surface-hover)"
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        )}
      </div>

      <ScopeFilterBar
        projects={projectFilterOptions}
        projectValue={project}
        onProjectChange={setProject}
        allProjectLabel={isScopedSupervisor ? "全部管辖项目" : "全部项目"}
        projectCounts={listState === "ready" ? projectCounts : undefined}
        cohorts={cohorts}
        cohortValue={cohortId}
        onCohortChange={setCohortId}
        includeUnassignedCohort
        groupBy={groupBy}
        onGroupByChange={setGroupBy}
        allowCohortGroup
        extraFiltered={extraFiltered}
        onResetAll={handleResetAll}
      />

      {listState === "ready" && filteredTeachers.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-secondary">
          <span>
            共匹配 {filteredTeachers.length} 位新师 · 第 {safePage} / {totalPages} 页（每页 {PAGE_SIZE} 条）
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => changePage(safePage - 1)}
              className="btn-secondary px-3 py-1.5 rounded-lg disabled:opacity-40 disabled:cursor-not-allowed"
            >
              上一页
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => changePage(Math.min(totalPages, safePage + 1))}
              className="btn-secondary px-3 py-1.5 rounded-lg disabled:opacity-40 disabled:cursor-not-allowed"
            >
              下一页
            </button>
          </div>
        </div>
      )}

      <BentoCard padding="none" className="overflow-x-auto">
        {listState === "loading" ? (
          <p role="status" className="p-6 text-secondary">正在加载新师档案…</p>
        ) : listState !== "ready" ? (
          <div className="m-4 rounded-xl p-4 surface-danger-soft">
            <p role="alert">{listState === "denied" ? "目前无法查看新师档案，请检查登录状态或访问权限。" : "没能加载新师档案。筛选条件已保留。"}</p>
            <button type="button" onClick={() => load()} className="btn-secondary mt-2 px-3 py-2">重新加载档案</button>
          </div>
        ) : filteredTeachers.length === 0 ? (
          <EmptyState
            illustration="compass"
            title="暂无符合当前筛选的新师档案"
            description="调整筛选条件或新建候选人档案后即可在此查看。"
          />
        ) : (
        <table className="w-full min-w-[1240px] text-left border-collapse">
          <thead>
            <tr className="border-b border-(--border-subtle) bg-(--surface-subtle) text-[11px] font-bold text-secondary">
              <th className="py-3.5 px-5">新师与学历</th>
              <th className="py-3.5 px-4">项目 / 批次 / 校区 / 导师</th>
              <th className="py-3.5 px-4">当前阶段</th>
              <th className="py-3.5 px-4">职前与终试</th>
              <th className="py-3.5 px-4">岗前汇总</th>
              <th className="py-3.5 px-4">带教汇总</th>
              <th className="py-3.5 px-4">课检与 10 维能力</th>
              {showSensitive && <th className="py-3.5 px-4">GPI 与关注提示</th>}
              <th className="py-3.5 px-5 text-right">操作</th>
            </tr>
          </thead>
          {groups.map((group) => (
            <tbody key={group.key} className="divide-y divide-(--border-subtle) text-sm">
              {groupBy !== "none" && (
                <tr>
                  <th scope="rowgroup" colSpan={showSensitive ? 9 : 8} className="p-2">
                    {group.items.length < group.totalCount ? (
                      <div className="surface-subtle flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5">
                        <div className="flex flex-wrap items-center gap-2">
                          {groupBy === "project" ? (
                            <ProjectBadge project={group.label} size="md" />
                          ) : (
                            <CohortBadge
                              kind="preservice"
                              name={group.label}
                              mode={group.mode}
                              status={group.status}
                              showPrefix
                              size="md"
                            />
                          )}
                          {group.status && (
                            <span className="text-xs font-medium text-muted">{group.status}</span>
                          )}
                        </div>
                        <span className="text-xs font-semibold text-secondary tabular-nums">
                          本页 {group.items.length} 人 / 该组共 {group.totalCount} 人
                        </span>
                      </div>
                    ) : (
                      <GroupHeader kind={groupBy} title={group.label} count={group.totalCount}
                        mode={group.mode} status={group.status} />
                    )}
                  </th>
                </tr>
              )}
              {group.items.map((t) => {
                const { risks } = t;
                const pts = t.training?.points;
                const subj = t.training?.subject;
                const entry = t.training?.entry;
                const hasAnyTraining = pts != null || subj != null || (entry != null && entry !== "待核验");
                const preserviceSummary = t.stageSummary?.preservice;
                const onboardingSummary = t.stageSummary?.onboarding;
                const mentorshipSummary = t.stageSummary?.mentorship;
                const preservicePoints = preserviceSummary?.points ?? t.training?.points ?? null;
                const subjectScore = t.training?.subject ?? null;
                const finalDecision = preserviceSummary?.finalDecision ?? t.training?.entry ?? "待核验";
                const hasOnboardingData =
                  Boolean(onboardingSummary) &&
                  (onboardingSummary?.attendedDays != null || onboardingSummary?.contestAverage != null);
                const { latestInsp, conclusionLabel, isPotentialModel } = latestInspectionSummary(
                  t.qualityInspectionRecords
                );
                const { strength: topStrength, focus: topFocus } = capabilityHighlights(
                  t.capabilityProfile
                );
                const cleanSchool = t.university && t.university !== "待补录" ? t.university : "";
                const cleanTag = t.schoolTag && t.schoolTag !== "待补录" ? t.schoolTag : "";
                const eduParts = [
                  cleanSchool ? (cleanTag ? `${cleanSchool}（${cleanTag}）` : cleanSchool) : cleanTag,
                  t.education && t.education !== "待补录" ? t.education : "",
                  t.major && t.major !== "待补录" ? t.major : "",
                  t.graduationYear ? `${t.graduationYear}届` : "",
                ].filter(Boolean);
                return (
                  <tr key={t.id} className="hover:bg-(--surface-hover) transition-colors group">
                    <td className="py-4 px-5">
                      <div className="flex items-center gap-2">
                        <Link
                          href={`/teachers/${t.id}`}
                          className="font-bold text-(--page-text) group-hover:text-(--brand-color)"
                        >
                          {t.name}
                        </Link>
                        <span className="text-[11px] font-mono text-muted">{t.candidateCode}</span>
                        {t.isExcellent && (
                          <span className="surface-warm-soft inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full border font-bold">
                            <Sparkles className="w-2.5 h-2.5" /> 优秀
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-secondary mt-0.5">
                        {eduParts.length > 0 ? eduParts.join(" · ") : "学历背景待补录"}
                      </div>
                    </td>

                    <td className="py-4 px-4 whitespace-nowrap">
                      <ProjectCohortTags project={t.project} cohort={t.cohort} onboardDate={t.onboardDate} showMonthFallback />
                      <div className="text-xs text-secondary mt-1">
                        {t.classRole} ·{" "}
                        {t.targetCampus ? `${t.targetCampus} · ` : ""}
                        导师：<strong className="text-(--page-text)">{t.mentorName || "待分配"}</strong>
                      </div>
                    </td>

                    <td className="py-4 px-4 whitespace-nowrap">
                      <StatusBadge
                        tone={t.bookingBlocked ? "warm" : STAGE_TONE[displayStageLabel(t.stage)] || "neutral"}
                        label={t.bookingBlocked ? "录用待核实" : displayStageLabel(t.stage)}
                        icon={t.stage === "独立阶段" && !t.bookingBlocked ? <CheckCircle2 className="w-3 h-3" /> : undefined}
                        className="whitespace-nowrap"
                      />
                      {t.stage === "项目试用期" && (
                        <div className="text-[11px] text-brand font-medium mt-1 flex items-center gap-1.5">
                          <span>入职第 {t.onboardWeeks} 周</span>
                          {t.probationReview?.status === "待主管审批" && (
                            <span className="surface-warm-soft px-1.5 py-0.5 rounded-full border font-semibold">
                              待终审转正
                            </span>
                          )}
                        </div>
                      )}
                    </td>

                    <td className="py-4 px-4 whitespace-nowrap">
                      {t.stage === "待入营" && !hasAnyTraining && !preserviceSummary ? (
                        <div className="text-xs text-muted">尚未入营</div>
                      ) : (
                        <div className="text-xs text-secondary space-y-0.5">
                          <div>
                            积分：
                            <strong className="text-(--page-text)">
                              {preservicePoints == null ? "待补录" : `${preservicePoints} 分`}
                            </strong>
                          </div>
                          <div>
                            功底测：
                            <strong className="text-(--page-text)">
                              {subjectScore == null ? "待补录" : `${subjectScore} 分`}
                            </strong>
                          </div>
                          <div>
                            终试：
                            <strong className="text-(--page-text)">{finalDecision || "待核验"}</strong>
                          </div>
                        </div>
                      )}
                    </td>

                    <td className="py-4 px-4 whitespace-nowrap">
                      {hasOnboardingData && onboardingSummary ? (
                        <div className="text-xs text-secondary space-y-0.5">
                          <div>
                            已签到：
                            <strong>
                              {onboardingSummary.attendedDays == null
                                ? "—"
                                : `${onboardingSummary.attendedDays} 天`}
                            </strong>
                          </div>
                          <div>
                            赛课均分：
                            <strong>
                              {onboardingSummary.contestAverage == null
                                ? "—"
                                : onboardingSummary.contestAverage}
                            </strong>
                          </div>
                        </div>
                      ) : (
                        <span className="text-xs text-muted">未参营（选配）</span>
                      )}
                    </td>

                    <td className="py-4 px-4 whitespace-nowrap">
                      {mentorshipSummary ? (
                        <div className="text-xs text-secondary space-y-0.5">
                          <div>
                            记录：
                            <strong>{mentorshipSummary.logCount} 次</strong>
                          </div>
                          <div>
                            最近：
                            <strong>{mentorshipSummary.latestLogDate ?? "—"}</strong>
                          </div>
                        </div>
                      ) : (
                        <span className="text-xs text-muted">—</span>
                      )}
                    </td>

                    <td className="py-4 px-4">
                      <div className="max-w-[220px] min-w-0 space-y-1.5 text-xs">
                        {latestInsp ? (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <StatusBadge
                              tone={inspectionConclusionTone(conclusionLabel)}
                              label={conclusionLabel}
                              className="!px-2 !py-0.5 !text-[10px]"
                            />
                            {isPotentialModel && (
                              <span className="surface-warm-soft inline-flex items-center rounded-full border px-1.5 py-0.5 text-[10px] font-semibold">
                                高潜模范
                              </span>
                            )}
                          </div>
                        ) : (
                          <div className="text-xs text-muted">暂未课检</div>
                        )}
                        {(topStrength || topFocus) && (
                          <div className="flex flex-wrap items-center gap-1">
                            {topStrength && (
                              <span className="surface-growth-soft inline-flex max-w-full items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold">
                                <span className="break-words">
                                  优势：{capabilityDisplayName(topStrength)}
                                </span>
                              </span>
                            )}
                            {topFocus && (
                              <span className="surface-warm-soft inline-flex max-w-full items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold">
                                <span className="break-words">
                                  待提升：{capabilityDisplayName(topFocus)}
                                </span>
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </td>

                    {showSensitive && (
                      <td className="py-4 px-4">
                        <div className="text-xs text-secondary">
                          基础 <strong>{t.assessment?.gpiBaseScore ?? "-"}</strong> · 抗压{" "}
                          <strong>{t.assessment?.gpiStressScore ?? "-"}</strong>
                        </div>
                        <div className="flex flex-wrap gap-1 mt-1">
                          {risks.slice(0, 3).map((r, i) => (
                            <StatusBadge
                              key={i}
                              tone={r.severity === "positive" ? "success" : r.severity === "high" ? "danger" : "warm"}
                              label={displayRiskBadgeLabel(r.label)}
                              className="!px-2 !py-0.5 !text-[10px]"
                              icon={
                                r.severity === "positive" ? (
                                  <Sparkles className="w-2.5 h-2.5 shrink-0" />
                                ) : (
                                  <AlertTriangle className="w-2.5 h-2.5 shrink-0" />
                                )
                              }
                            />
                          ))}
                        </div>
                      </td>
                    )}

                    <td className="py-4 px-5 text-right whitespace-nowrap">
                      <Link
                        href={`/teachers/${t.id}`}
                        className="surface-subtle group-hover:bg-(--brand-color) inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border text-xs font-semibold text-secondary group-hover:text-white transition-all whitespace-nowrap"
                      >
                        查看档案 <ChevronRight className="w-3.5 h-3.5" />
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          ))}
        </table>
        )}
      </BentoCard>

      {listState === "ready" && filteredTeachers.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-secondary">
          <span>
            共匹配 {filteredTeachers.length} 位新师 · 第 {safePage} / {totalPages} 页（每页 {PAGE_SIZE} 条）
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => changePage(safePage - 1)}
              className="btn-secondary px-3 py-1.5 rounded-lg disabled:opacity-40 disabled:cursor-not-allowed"
            >
              上一页
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => changePage(Math.min(totalPages, safePage + 1))}
              className="btn-secondary px-3 py-1.5 rounded-lg disabled:opacity-40 disabled:cursor-not-allowed"
            >
              下一页
            </button>
          </div>
        </div>
      )}

      {/* HR New Candidate Modal with Full Fields + Auto GPI PDF Parser */}
      <ModalPortal open={showAdd} onClose={() => setShowAdd(false)} maxWidth="max-w-3xl">
        <form onSubmit={handleCreate} className="space-y-4 max-h-[82vh] overflow-y-auto pr-1">
          <h2 className="text-lg font-extrabold text-(--page-text)">新建候选人档案</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="block font-semibold text-secondary mb-1">姓名 *</label>
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-secondary mb-1">建档流转阶段</label>
              <select
                value={form.stage}
                onChange={(e) => setForm({ ...form, stage: e.target.value, cohortId:"" })}
                className="input-refined w-full px-3 py-2 font-semibold"
              >
                <option value="待入营">待入营（追踪到营率）</option>
                <option value="职前培训中">直接进入职前培训中</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-secondary mb-1">报考项目</label>
              <select
                required value={form.project}
                onChange={(e) => setForm({ ...form, project: e.target.value })}
                className="input-refined w-full px-3 py-2"
              >
                <option value="">请选择报考项目</option>
                {projects.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-secondary mb-1">性别 / 年龄</label>
              <div className="flex gap-1.5">
                <select
                  value={form.gender}
                  onChange={(e) => setForm({ ...form, gender: e.target.value })}
                  className="input-refined w-20 px-2 py-2"
                >
                  <option value="">待补录</option>
                  <option value="女">女</option>
                  <option value="男">男</option>
                </select>
                <input
                  type="number"
                  min={18}
                  max={60}
                  placeholder="待补录" value={form.age}
                  onChange={(e) => setForm({ ...form, age: e.target.value })}
                  className="input-refined flex-1 px-2 py-2"
                />
              </div>
            </div>
            <div>
              <label className="block font-semibold text-secondary mb-1">手机号</label>
              <input
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="138..."
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-secondary mb-1">户籍</label>
              <input
                value={form.hometown}
                onChange={(e) => setForm({ ...form, hometown: e.target.value })}
                placeholder="如：北京海淀"
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-secondary mb-1">现居住区域（通勤评估）</label>
              <input
                value={form.residenceArea}
                onChange={(e) => setForm({ ...form, residenceArea: e.target.value })}
                placeholder="如：通州梨园"
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-secondary mb-1">目标授课校区</label>
              <select
                value={form.targetCampus}
                onChange={(e) => setForm({ ...form, targetCampus: e.target.value })}
                className="input-refined w-full px-3 py-2"
              >
                <option value="">待定 / 统筹分配</option>
                {campuses.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-secondary mb-1">最高学历</label>
              <select
                value={form.education}
                onChange={(e) => setForm({ ...form, education: e.target.value })}
                className="input-refined w-full px-3 py-2"
              >
                <option value="">待补录</option>
                <option value="本科">本科</option>
                <option value="硕士">硕士</option>
                <option value="博士">博士</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-secondary mb-1">毕业院校</label>
              <input
                value={form.university}
                onChange={(e) => setForm({ ...form, university: e.target.value })}
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-secondary mb-1">学校标签</label>
              <select
                value={form.schoolTag}
                onChange={(e) => setForm({ ...form, schoolTag: e.target.value })}
                className="input-refined w-full px-3 py-2"
              >
                <option value="">待补录</option>
                {schoolTypes.map(x=><option key={x}>{x}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-secondary mb-1">专业</label>
              <input
                value={form.major}
                onChange={(e) => setForm({ ...form, major: e.target.value })}
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-secondary mb-1">专业类别</label>
              <select aria-label="专业类别" className="input-refined w-full px-3 py-2" value={form.majorCategory}
                onChange={e=>setForm({...form,majorCategory:e.target.value})}>
                <option value="">待补录</option>
                {majorTypes.map(x=><option key={x}>{x}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-secondary mb-1">毕业年份</label>
              <input
                type="number"
                min={1900} max={2099} placeholder="待补录"
                value={form.graduationYear}
                onChange={(e) => setForm({ ...form, graduationYear: e.target.value })}
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-secondary mb-1">教资状态</label>
              <select
                value={form.certStatus}
                onChange={(e) => setForm({ ...form, certStatus: e.target.value })}
                className="input-refined w-full px-3 py-2"
              >
                <option value="">待补录</option>
                <option value="已持证">已持证</option>
                <option value="笔试已通过">笔试已通过</option>
                <option value="无教资">无教资</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-secondary mb-1">期望薪资 / 渠道</label>
              <div className="flex gap-1.5">
                <input
                  placeholder="待补录" value={form.expectedSalary}
                  onChange={(e) => setForm({ ...form, expectedSalary: e.target.value })}
                  className="input-refined w-20 px-2 py-2"
                />
                <select
                  value={form.channel}
                  onChange={(e) => setForm({ ...form, channel: e.target.value })}
                  className="input-refined flex-1 px-2 py-2"
                >
                  <option value="">待补录</option>
                  {["BOSS直聘", "智联", "校招", "内推", "公众号"].map((ch) => (
                    <option key={ch} value={ch}>{ch}</option>
                  ))}
                </select>
              </div>
            </div>
            {form.stage === "职前培训中" && (
              <div>
                <label className="block font-semibold text-secondary mb-1">职前批次</label>
                <select
                  required value={form.cohortId}
                  onChange={(e) => setForm({ ...form, cohortId: e.target.value })}
                  className="input-refined w-full px-3 py-2"
                >
                  <option value="">请选择进行中的职前批次</option>
                  {cohorts.filter(c => c.status !== "已结营").map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
            )}
            <div className="col-span-2 flex items-end pb-1">
              <label className="flex items-center gap-2 font-semibold text-(--page-text) cursor-pointer">
                <span>考公 / 考研 / 编制备考计划</span>
                <select value={form.hasCivilServicePlan} className="input-refined px-2 py-1.5"
                  onChange={e => setForm({...form, hasCivilServicePlan:e.target.value})}>
                  <option value="">待补录</option>
                  <option value="是">有</option>
                  <option value="否">无</option>
                </select>
              </label>
            </div>
            <div className="col-span-2">
              <label className="block font-semibold text-secondary mb-1">
                过往工作 / 实习背景简述（导师与主管可见，辅助接手交接）
              </label>
              <input
                value={form.priorBackground}
                onChange={(e) => setForm({ ...form, priorBackground: e.target.value })}
                placeholder="如：曾任小学英语助教半年 / 有少儿研学带团经验"
                className="input-refined w-full px-3 py-2"
              />
            </div>
            <div className="col-span-2">
              <label className="block font-semibold text-secondary mb-1">
                脱敏沟通风格与抗压适配建议（对导师/主管可见，不含心理敏感原分）
              </label>
              <input
                value={form.commStyleSummary}
                onChange={(e) => setForm({ ...form, commStyleSummary: e.target.value })}
                placeholder="如：反馈建议时多给正面铺垫再拆实操动作；高节奏下注意排课循序渐进"
                className="input-refined w-full px-3 py-2"
              />
            </div>
          </div>

          <div className="surface-subtle p-4 rounded-xl border space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-(--page-text) flex items-center gap-1.5">
                <FileSearch className="w-3.5 h-3.5 text-brand" />
                北森 GPI 测评与初复试原件（上传 GPI PDF 自动解析回填）
              </span>
            </div>
            {uploadErr && (
              <div role="alert" className="surface-danger-soft p-2 rounded-lg border text-xs font-semibold">
                {uploadErr}
              </div>
            )}
            {parseTip && (
              <div className="surface-brand-soft p-2 rounded-lg border text-xs font-semibold">
                {parseTip}
              </div>
            )}
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-secondary mb-1">GPI 报告 PDF 原件（自动解析）</label>
                <input
                  type="file"
                  accept=".pdf"
                  onChange={(e) => handleUploadAndParseGpi(e.target.files?.[0])}
                  className="text-xs w-full"
                />
                {uploadingKind === "gpi" && (
                  <div className="text-[11px] text-brand mt-0.5">正在上传并解析 GPI 指标...</div>
                )}
                {form.gpiPdfKey && (
                  <div className="text-[11px] text-(--growth-color) mt-0.5 truncate">
                    ✓ 已存储：{form.gpiPdfName}
                  </div>
                )}
              </div>
              <div>
                <label className="block text-secondary mb-1">初复试评价 PDF 原件</label>
                <input
                  type="file"
                  accept=".pdf"
                  onChange={(e) => handleUploadInterviewPdf(e.target.files?.[0])}
                  className="text-xs w-full"
                />
                {uploadingKind === "interview" && (
                  <div className="text-[11px] text-brand mt-0.5">正在上传 PDF...</div>
                )}
                {form.interviewPdfKey && (
                  <div className="text-[11px] text-(--growth-color) mt-0.5 truncate">
                    ✓ 已存储：{form.interviewPdfName}
                  </div>
                )}
              </div>
              <div>
                <label className="block text-secondary mb-1">GPI 推荐等级</label>
                <select
                  value={form.gpiRecommendation}
                  onChange={(e) => setForm({ ...form, gpiRecommendation: e.target.value })}
                  className="input-refined w-full px-2.5 py-1.5"
                >
                  <option value="">待补录</option>
                  <option value="强烈推荐">强烈推荐</option>
                  <option value="比较推荐">比较推荐</option>
                  <option value="谨慎推荐">谨慎推荐</option>
                  <option value="不推荐">不推荐</option>
                </select>
              </div>
              <div>
                <label className="block text-secondary mb-1">适应节奏与承压参考</label>
                <select
                  value={form.gpiRiskLevel}
                  onChange={(e) => setForm({ ...form, gpiRiskLevel: e.target.value })}
                  className="input-refined w-full px-2.5 py-1.5"
                >
                  <option value="">待补录</option>
                  <option value="低">低</option>
                  <option value="中">中</option>
                  <option value="高">高</option>
                </select>
              </div>
              <div>
                <label className="block text-secondary mb-1">教师基础分 (0-10)</label>
                <input
                  type="number"
                  step="0.1"
                  max={10}
                  min={0}
                  value={form.gpiBaseScore}
                  onChange={(e) => setForm({ ...form, gpiBaseScore: e.target.value })}
                  placeholder="可上传PDF自动解析"
                  className="input-refined w-full px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="block text-secondary mb-1">抗压性得分 (0-10)</label>
                <input
                  type="number"
                  step="0.1"
                  max={10}
                  min={0}
                  value={form.gpiStressScore}
                  onChange={(e) => setForm({ ...form, gpiStressScore: e.target.value })}
                  placeholder="可上传PDF自动解析"
                  className="input-refined w-full px-2.5 py-1.5"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs text-secondary mb-1">初复试关键摘要备注</label>
              <input
                value={form.firstInterviewNotes}
                onChange={(e) => setForm({ ...form, firstInterviewNotes: e.target.value })}
                placeholder="如：表达流畅、抗压需重点观察..."
                className="input-refined w-full px-2.5 py-1.5 text-xs"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="btn-secondary px-4 py-2 rounded-xl text-sm cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit" disabled={creating || !!uploadingKind}
              className="btn-primary-glow px-5 py-2 rounded-xl text-sm font-semibold cursor-pointer"
            >
              {creating ? "正在建档…" : "确认建档"}
            </button>
          </div>
        </form>
      </ModalPortal>
      <ContextualImportModal
        open={showImportModal}
        onClose={() => setShowImportModal(false)}
        title="批量导入档案与月报"
        subtitle="支持候选人建档、带班转化月报与历史离职记录导入；导入后会自动刷新列表。"
        allowedKinds={rosterImportKinds}
        onImported={() => load()}
      />
    </PageWrapper>
  );
}
