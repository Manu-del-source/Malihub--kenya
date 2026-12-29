"use client";

import { useEffect, useState } from "react";

type Season = "none" | "christmas" | "new-year" | "eid" | "black-friday";
type Setting = { season: Season; message: string | null };

const labels: Record<Exclude<Season, "none">, string> = {
  christmas: "Christmas",
  "new-year": "New Year",
  eid: "Eid Mubarak",
  "black-friday": "Black Friday",
};

function ChristmasTrim({ mirrored = false }: { mirrored?: boolean }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 240 92"
      preserveAspectRatio="xMinYMid meet"
      className={`pointer-events-none h-auto w-full select-none ${mirrored ? "justify-self-end -scale-x-100" : ""}`}
      fill="none"
    >
      {/* Evergreen garland, warm fairy lights and hanging ornaments. */}
      <path d="M-12 6Q52 35 110 12T244 7" stroke="#b98c47" strokeWidth="2" />
      {Array.from({ length: 13 }, (_, i) => {
        const x = i * 13 - 4;
        const y = 8 + 14 * Math.sin(i * Math.PI / 12);
        return (
          <g key={i} transform={`translate(${x} ${y}) rotate(${i % 2 ? 18 : -18})`}>
            <path d="M-10 0H13" stroke="#698b55" strokeWidth="2" />
            <path d="M-7 0l-8-9M-3 0l-5-12M2 0l2-12M7 0l8-10M-7 0l-8 9M-2 0l-4 12M3 0l3 12M8 0l8 9" stroke="#285c43" strokeWidth="2.5" strokeLinecap="round" />
            <path d="M-6 0l-6-7M1 0l1-9M7 0l6 6" stroke="#92a96a" strokeWidth="1.2" strokeLinecap="round" />
            {i % 2 === 0 && <circle cx="4" cy="4" r="2.8" fill="#ffe0a0" stroke="#bc8d43" />}
          </g>
        );
      })}
      <path d="M38 19v20m57-17v18m56-29v10" stroke="#f2d6a0" />
      <rect x="34" y="36" width="8" height="5" rx="1" fill="#d9ae69" />
      <circle cx="38" cy="53" r="14" fill="#aa303e" stroke="#f0cb88" strokeWidth="1.4" />
      <path d="M25 49q13 8 26 0M26 56q12 8 24 0" stroke="#f5d195" strokeWidth="1.8" />
      <path d="M95 38c-21 15-17 24 0 34 17-10 21-19 0-34Z" fill="#d5a452" stroke="#ffe5aa" />
      <path d="M95 42q-8 12 0 25" stroke="#fff0c3" strokeWidth="2" />
      <path d="m151 21 3 8 9 1-7 6 2 9-7-5-7 5 2-9-7-6 9-1Z" fill="#f9db91" />
      {/* Wrapped Christmas gifts and small stars at the lower edge. */}
      <rect x="4" y="68" width="31" height="23" rx="2" fill="#276249" />
      <path d="M19 68v23M4 75h31" stroke="#eac47f" strokeWidth="3" />
      <path d="M19 68c-15-1-10-12-5-7l5 7c5-12 13-9 9-4-2 3-6 4-9 4Z" stroke="#eac47f" strokeWidth="2" />
      <rect x="44" y="76" width="31" height="15" rx="2" fill="#c04a49" />
      <path d="M60 76v15M44 81h31" stroke="#f1ce89" strokeWidth="3" />
      <path d="m133 65 2 6 6 2-6 2-2 6-2-6-6-2 6-2ZM190 24l2 5 5 2-5 2-2 5-2-5-5-2 5-2ZM217 64l1 4 4 1-4 1-1 4-1-4-4-1 4-1Z" fill="#f6dba1" />
      <circle cx="177" cy="66" r="1.5" fill="#f6dba1" />
      <circle cx="209" cy="13" r="1.5" fill="#f6dba1" />
    </svg>
  );
}

function NewYearTrim() {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 138 52" fill="none">
      <g strokeLinecap="round">
        {[0, 1].map((index) => (
          <g key={index} transform={index ? "translate(83 33) scale(.68)" : "translate(32 24)"}
            stroke={index ? "#90dbff" : "#ffda83"}>
            {Array.from({ length: 12 }, (_, ray) => (
              <path key={ray} transform={`rotate(${ray * 30})`}
                d="M0 -5V-15 M0 -19v-1 M3 -8l1 -4" strokeWidth="1.6" />
            ))}
          </g>
        ))}
      </g>
      <path fill="#fff1bb" d="M62 5l2 6 6 2-6 2-2 6-2-6-6-2 6-2zM112 19l1.5 4.5L118 25l-4.5 1.5L112 31l-1.5-4.5L106 25l4.5-1.5zM52 35l1 3 3 1-3 1-1 3-1-3-3-1 3-1z" />
      <path stroke="#efb560" strokeWidth="2" d="M3 34l3-4m50-5 4 2m34-13 4-5m5 28 3 3m18-28 3 2" />
    </svg>
  );
}

export function SeasonalExperience() {
  const [setting, setSetting] = useState<Setting | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const response = await fetch("/api/site-experience", { cache: "no-store" });
        if (!response.ok) return;
        const value = await response.json() as Setting;
        if (!active) return;
        setSetting(value);
        if (value.season === "none") {
          document.documentElement.removeAttribute("data-seasonal-mode");
        } else {
          document.documentElement.dataset.seasonalMode = value.season;
        }
      } catch {
        // The normal storefront remains available if the settings endpoint is unavailable.
      }
    };
    void load();
    const refresh = () => void load();
    const interval = window.setInterval(refresh, 60_000);
    window.addEventListener("focus", refresh);
    window.addEventListener("seasonal-mode-updated", refresh);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("seasonal-mode-updated", refresh);
    };
  }, []);

  if (!setting || setting.season === "none") return null;
  if (setting.season === "christmas") {
    return (
      <aside
        aria-label="Christmas at MaliHub"
        className="relative isolate grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)_minmax(0,1fr)] items-center overflow-hidden border-b border-[#cba568] bg-[#4b1420] text-center text-[#fff1d5] [background-image:radial-gradient(ellipse_at_center,#84333b_0%,#4b1420_65%,#233c2c_100%)] sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)_minmax(0,15rem)]"
      >
        <ChristmasTrim />
        <div className="min-w-0 px-1 py-2 sm:py-3">
          <p className="text-[9px] font-semibold uppercase tracking-[0.22em] text-[#efd098] sm:text-xs">✦ Festive season ✦</p>
          <p className="mt-0.5 font-display text-sm font-semibold leading-tight [overflow-wrap:anywhere] sm:text-2xl">
            {setting.message || "Merry Christmas from MaliHub"}
          </p>
          <div aria-hidden="true" className="mx-auto mt-1.5 h-px w-16 bg-gradient-to-r from-transparent via-[#e9bd72] to-transparent sm:w-32" />
        </div>
        <ChristmasTrim mirrored />
      </aside>
    );
  }
  if (setting.season === "new-year") {
    return (
      <aside className="new-year-banner" aria-label="New Year at MaliHub">
        <NewYearTrim />
        <p className="font-display">{setting.message?.trim() || "Happy New Year from MaliHub"}</p>
        <NewYearTrim />
      </aside>
    );
  }
  const label = labels[setting.season];
  const defaultMessage = setting.season === "eid"
    ? "Eid Mubarak from MaliHub"
    : "Seasonal deals are live on MaliHub";

  return (
    <>
      <div className="seasonal-ribbon fixed inset-x-0 top-0 z-[80] flex min-h-9 items-center justify-center gap-2 px-4 py-2 text-center text-xs font-semibold backdrop-blur-md sm:text-sm">
        <span aria-hidden>{setting.season === "eid" ? "☾" : "✧"}</span>
        <span>{setting.message || defaultMessage}</span>
        <span className="sr-only">{label} seasonal theme active</span>
      </div>
    </>
  );
}
