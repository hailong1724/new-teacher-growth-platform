import React from "react";

type IllustrationProps = { className?: string };

const brand = "var(--brand-color)";
const growth = "var(--growth-color)";
const warm = "var(--warm-color)";
const mint = "var(--brand-soft)";
const gold = "var(--warm-soft)";
const paper = "var(--surface-card)";
const line = "var(--border-strong)";

export function CampusMark({ className }: IllustrationProps) {
  return (
    <svg aria-hidden="true" className={className} viewBox="0 0 36 36" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="m3 11 15-7 15 7-15 7z" fill="currentColor" stroke="none" />
      <path d="M9 15v4q9 6 18 0v-4M32 12v7m-14 4v9" />
      <path d="M18 31Q8 32 6 23q10-1 12 8Zm0 0q2-9 12-8-3 9-12 8Z" fill="currentColor" stroke="none" />
    </svg>
  );
}

const stages = [
  { key: "seed", title: "播种", subtitle: "入营启程" },
  { key: "sprout", title: "破土", subtitle: "职前打磨" },
  { key: "bud", title: "含苞", subtitle: "岗前试炼" },
  { key: "bloom", title: "绽放", subtitle: "独立履职" },
];

function StageIcon({ index }: { index: number }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 40 40" className="size-8" fill="none" strokeLinecap="round">
      {index === 0 ? (
        <>
          <path d="M10 24C10 13 22 12 29 8c2 11 0 22-11 23-5 0-8-3-8-7Z" fill={warm} />
          <path d="M14 28q2-6 10-12" stroke={gold} strokeWidth="2" />
        </>
      ) : (
        <>
          <path d="M20 34Q21 23 19 14" stroke={brand} strokeWidth="2.5" />
          <path d="M20 27Q7 28 5 16q12-1 15 11Z" fill={growth} />
          <path d={index === 1 ? "M20 20Q20 7 35 7q-1 13-15 13Z" : "M20 31Q22 20 34 21q-2 10-14 10Z"} fill={brand} />
          {index === 2 && <path d="M19 21C9 19 10 10 12 6l4 3 3-6 4 6 4-3q3 12-8 15Z" fill={warm} />}
          {index === 3 && (
            <g fill={warm}>
              {[0, 72, 144, 216, 288].map((angle) => (
                <ellipse key={angle} cx="19" cy="6.5" rx="4.3" ry="5.5" transform={`rotate(${angle} 19 12)`} />
              ))}
              <circle cx="19" cy="12" r="4" fill={gold} />
            </g>
          )}
        </>
      )}
    </svg>
  );
}

type GrowthPathProps = {
  currentStep: number | null;
  steps?: ReadonlyArray<{ key: string; title: string; subtitle: string; icon?: number }>;
  className?: string;
};

export function SproutGrowthPath({ currentStep, steps = stages, className = "" }: GrowthPathProps) {
  const nodes = steps;
  if (!nodes.length) return null;
  const last = nodes.length - 1;
  const current = currentStep === null ? -1 : Math.min(last, Math.max(0, Math.floor(currentStep)));
  const inset = 50 / nodes.length;
  const curve = "M0 16" + "c32 -18 68 18 100 0".repeat(last);
  return (
    <ol aria-label="当前成长阶段" className={`relative flex ${className}`}>
      {last > 0 && (
        <li aria-hidden="true" className="absolute top-2 h-8" style={{ left: `${inset}%`, right: `${inset}%` }}>
          <svg aria-hidden="true" viewBox={`0 0 ${last * 100} 32`} preserveAspectRatio="none" className="size-full" fill="none" strokeWidth="3">
            <path d={curve} stroke={line} />
            <path d={curve} stroke={brand} pathLength="1" strokeDasharray="1" strokeDashoffset={1 - Math.max(0, current) / last}
              className="motion-safe:transition-[stroke-dashoffset] motion-safe:duration-700" />
          </svg>
        </li>
      )}
      {nodes.map((step, index) => (
        <li key={step.key} aria-current={index === current ? "step" : undefined}
          className="relative flex min-w-0 flex-1 flex-col items-center gap-1 text-center">
          <span className={`grid size-12 place-items-center rounded-full border ${
            index <= current ? "surface-brand-soft" : "border-(--border-strong) bg-(--surface-card)"
          } ${index === current ? "ring-2 ring-(--brand-color) ring-offset-2" : ""}`}>
            <StageIcon index={step.icon ?? index} />
          </span>
          <span className={`mt-1 text-sm ${index === current ? "text-brand font-bold underline underline-offset-4" : "font-medium text-(--page-text)"}`}>{step.title}</span>
          <span className="text-secondary text-xs">{step.subtitle}</span>
        </li>
      ))}
    </ol>
  );
}

function Spark({ x, y, size = 1 }: { x: number; y: number; size?: number }) {
  return <path transform={`translate(${x} ${y}) scale(${size})`} d="M0-8Q1-1 7 0Q1 1 0 8Q-1 1-7 0Q-1-1 0-8Z" />;
}

function CampusTree({ x, y, scale }: { x: number; y: number; scale: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <path d="M0-9C-28-9-10-67 0-67S29-9 0-9" />
      <path d="M0 0v-49m0 21-7-8m7 15 8-11" fill="none" stroke={brand} strokeWidth="2" strokeLinecap="round" />
    </g>
  );
}

export function WelcomeCampusIllustration({ className }: IllustrationProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 480 290" className={className} fill="none" strokeLinejoin="round" strokeLinecap="round">
      {/* Dawn above a campus unfolding from a book. */}
      <circle cx="309" cy="111" r="86" fill={gold} opacity=".08" />
      <circle cx="309" cy="111" r="69" fill="#ffcd73" />
      <circle cx="309" cy="111" r="96" stroke={gold} opacity=".22" strokeDasharray="1 6" />
      <path d="M45 107h83m-65-6q0-11 12-10 12-23 31 0 14-3 18 10Zm275-11h91m-83-7q5-11 16-8 13-29 34-4 14-2 17 12Z" stroke={mint} fill={mint} opacity=".83" />
      <path d="M45 71q16-34 43-11c27 23 52-15 26-15s-9 50 69-5" stroke={gold} strokeDasharray="4 5" strokeWidth="1.5" />
      <path d="m161 32 55-18-28 39-5-13Z" fill={paper} />
      <path d="m183 40 33-26-39 21 1 16Z" fill={gold} />
      <path d="m178 51 5-11 3 7Z" fill="#edaa43" />
      <g fill={gold}><Spark x={35} y={135} /><Spark x={427} y={114} /><Spark x={128} y={22} size={0.65} /><Spark x={391} y={33} /></g>
      <path d="M43 208Q67 94 166 144t162-7q77-44 105 65Z" fill={mint} opacity=".32" />
      <path d="M48 215Q135 83 238 178q94-80 194 32Z" fill={growth} />
      <g fill="#a6dfb5">
        <CampusTree x={105} y={192} scale={1.12} /><CampusTree x={387} y={196} scale={1.25} />
      </g>
      <g fill="#5fbfa4">
        <CampusTree x={83} y={193} scale={0.76} /><CampusTree x={366} y={177} scale={0.83} />
      </g>
      <path d="M238 87V33" stroke={gold} strokeWidth="2" />
      <path d="M239 34q12-6 28 1l-7 6 7 6q-12-6-28-1Z" fill="#ffb350" />
      <path d="M213 98h50v63h-50Z" fill={gold} />
      <path d="m201 96 37-38 37 38Z" fill={brand} stroke={paper} strokeWidth="4" />
      <path d="M210 98h56" stroke="#efac48" strokeWidth="4" />
      <circle cx="238" cy="118" r="14" fill={paper} stroke={brand} strokeWidth="3" />
      <path d="M238 110v8l6 3" stroke={brand} strokeWidth="2.5" />
      <path d="M126 151h224v61H126Z" fill={gold} />
      <path d="m114 153 27-25h194l27 25Z" fill="#ffa946" />
      <path d="M115 154h246" stroke={paper} strokeWidth="5" />
      <g fill={brand}>
        {[138, 157, 176, 289, 308, 327].map((x) => (
          <path key={x} transform={`translate(${x} 165)`} d="M0 19V5a5 5 0 0 1 10 0v14ZM0 25h10v16H0Z" />
        ))}
      </g>
      <path d="M194 156h88v60h-88Z" fill={paper} />
      <path d="m184 158 54-29 54 29Z" fill={brand} stroke={paper} strokeWidth="5" />
      <path d="m211 153 27-14 27 14" stroke={mint} strokeWidth="2" />
      <path d="M220 216v-29a18 18 0 0 1 36 0v29Z" fill={brand} />
      <path d="M238 171v45m-17-26h34" stroke={mint} strokeWidth="2" />
      <path d="M206 167v39m64-39v39" stroke="#efd49b" strokeWidth="6" />
      <path d="M44 226Q49 183 96 192q18-29 61 5 37-7 60 15h43q28-26 57-14 44-37 68-6 45-20 55 30Z" fill="var(--brand-strong)" />
      <path d="M41 223q84-60 181-14h33q89-40 177 9l-185 29Z" fill="#79c897" />
      <path d="M224 207h29l21 22h-70Z" fill={gold} />
      {[false, true].map((mirror) => (
        <g key={String(mirror)} transform={mirror ? "translate(480 0) scale(-1 1)" : undefined}>
          <path d="M87 225Q47 198 55 140q47 27 32 85Z" fill="#a6dfb5" />
          <path d="M82 224q-57-3-65-56 53 16 65 56Z" fill="#ffc468" />
          <path d="m88 230-52-44m50 36-21-62" stroke={brand} strokeWidth="2" />
          <path d="M13 235q132-32 227 16v27q-115-47-223-33Z" fill="var(--sidebar-logo-inner)" stroke={gold} strokeWidth="2" />
          <path d="M31 223q114-37 209 13v35Q146 226 31 238Z" fill="#ffe5aa" />
          <path d="M40 214q105-32 200 22v20q-85-49-200-33Z" fill={paper} />
          <path d="M44 229q114-10 188 32" stroke={warm} opacity=".65" />
        </g>
      ))}
      <path d="M240 237v34" stroke="#e8b456" strokeWidth="2" />
      <path d="M316 228v44l9-10 10 5v-42Z" fill={warm} />
    </svg>
  );
}

function EmptyArt({ children, className }: React.PropsWithChildren<IllustrationProps>) {
  return (
    <svg aria-hidden="true" viewBox="0 0 128 92" className={className} fill="none" strokeLinecap="round" strokeLinejoin="round">
      <ellipse cx="64" cy="47" rx="47" ry="36" fill="var(--surface-subtle)" />
      <ellipse cx="64" cy="82" rx="36" ry="3" fill={line} opacity=".6" />
      <g fill={warm}><Spark x={23} y={24} /><Spark x={106} y={57} size={0.7} /></g>
      <circle cx="18" cy="61" r="3" fill={growth} /><circle cx="98" cy="18" r="3" fill={warm} />
      {children}
    </svg>
  );
}

export function EmptyGardenIllustration({ className }: IllustrationProps) {
  return (
    <EmptyArt className={className}>
      <path d="M64 57q-3-33 14-39" stroke={brand} strokeWidth="4" />
      <path d="M65 39Q65 7 94 10 92 37 65 39Z" fill={growth} />
      <path d="M63 46Q38 48 33 25q25-3 30 21Z" fill={brand} />
      <path d="m66 37 15-15M60 44 44 33" stroke={mint} strokeWidth="2" />
      <path d="M44 57h40l-5 24H49Z" fill={gold} stroke={warm} strokeWidth="2" />
      <rect x="40" y="51" width="48" height="10" rx="4" fill={warm} />
    </EmptyArt>
  );
}

export function AllCaughtUpIllustration({ className }: IllustrationProps) {
  return (
    <EmptyArt className={className}>
      <g stroke={warm} strokeWidth="3"><path d="M64 11V4m-17 9-4-6m38 6 4-6" /></g>
      <circle cx="64" cy="44" r="26" fill={mint} stroke={growth} strokeWidth="3" />
      <path d="m51 44 9 9 17-19" stroke={brand} strokeWidth="6" />
      <path d="M63 80Q34 82 30 59q20 1 33 21Zm2 0q14-20 33-21-4 23-33 21Z" fill={growth} />
    </EmptyArt>
  );
}

export function CompassIllustration({ className }: IllustrationProps) {
  return (
    <EmptyArt className={className}>
      <circle cx="62" cy="48" r="32" fill={paper} stroke={brand} strokeWidth="4" />
      <circle cx="62" cy="48" r="26" stroke={line} strokeWidth="3" strokeDasharray="2 8" />
      <path d="m82 26-12 29-16-14Z" fill={warm} />
      <path d="m42 70 12-29 16 14Z" fill={growth} />
      <circle cx="62" cy="48" r="5" fill={mint} stroke={brand} strokeWidth="2" />
      <g fill={warm}><Spark x={88} y={16} size={1.25} /></g>
    </EmptyArt>
  );
}
