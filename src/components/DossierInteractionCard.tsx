import type { DossierInteraction } from "@/lib/dossier-interaction";
import { displayStageLabel } from "@/lib/ui-copy";
import { StatusBadge } from "@/components/ui/Primitives";

const nextCheck = {
  opportunity_unverified: "有实际课堂机会后，请导师记录一次互动表现。",
  awaiting_observation: "已有授课记录，可请导师补一条真实课堂观察。",
  observation_recorded: "下次听课时，复看孩子的回应以及老师怎么调整。",
};

export function DossierInteractionCard({ data, stage }: { data: DossierInteraction; stage: string }) {
  const classroom = data.classroom;
  return (
    <section className="card-surface mt-4 min-w-0 space-y-3 p-4" aria-labelledby="dossier-interaction-heading" data-testid="dossier-interaction">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="dossier-interaction-heading" className="font-bold text-(--page-text)">低幼课堂互动</h2>
        <StatusBadge tone="neutral" label="仅内部可见 · 新师不可见" />
        <span className="text-xs text-muted">观察标准第 {data.version} 版</span>
      </div>
      <p className="text-sm text-secondary">
        当前阶段：{displayStageLabel(stage)}。看老师怎样示范或发出指令、孩子怎样回应，以及老师是否据此调整。
      </p>
      <div className="grid gap-2 text-sm sm:grid-cols-2">
        <div className="min-w-0 rounded-xl border border-(--border-subtle) p-3">
          <h3 className="font-semibold text-(--page-text)">终试模拟</h3>
          <p className="mt-1 text-secondary">
            {data.exam ? `${data.exam.recordedOn} 已登记终试评委记录；这一项未单独核验。` : "暂无可核对的同项目本轮终试记录；专项未核验。"}
          </p>
        </div>
        <div className="min-w-0 rounded-xl border border-(--border-subtle) p-3">
          <h3 className="font-semibold text-(--page-text)">实际课堂</h3>
          {classroom.state === "observation_recorded" ? (
            <p className="mt-1 text-secondary">
              {classroom.observedOn} · {classroom.course} · {classroom.setting}。已有课堂组织观察：{classroom.level}。这不是低幼互动的专项结论。
            </p>
          ) : (
            <p className="mt-1 text-secondary">
              {classroom.state === "awaiting_observation"
                ? `${classroom.taughtOn} 已记录实际授课，课堂观察待补。`
                : "暂无可核验的实际授课机会记录。"}
            </p>
          )}
        </div>
      </div>
      <div className="border-t border-(--border-subtle) pt-2 text-sm text-secondary">
        <p><strong>下一步：</strong>{nextCheck[classroom.state]}</p>
        <p className="mt-1 text-xs text-muted">
          当前带教导师：{data.mentor ?? "未分配或待核对"} · 建议放在前 4 周带教中；专项日期未记录。
        </p>
      </div>
    </section>
  );
}
