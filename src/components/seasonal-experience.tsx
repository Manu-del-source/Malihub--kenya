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
      viewBox="0 0 168 76"
      preserveAspectRatio="xMinYMid meet"
      className={`pointer-events-none h-auto w-full max-w-44 select-none ${mirrored ? "justify-self-end -scale-x-100" : ""}`}
      fill="none"
    >
      {/* A draped cord with three different hand-painted ornaments. */}
      <path d="M-6 2Q54 27 111 7T175 3" stroke="#cc9b51" strokeWidth="1.5" />
      <path d="M23 11v12m36-8v15m40-19v8" stroke="#ead3a4" />
      <rect x="20" y="22" width="6" height="4" rx="1" fill="#eac786" />
      <circle cx="23" cy="35" r="10" fill="#b93c48" stroke="#f2c586" />
      <path d="m14 32 17 6m-16-10 17 6" stroke="#f8d6a1" strokeWidth="2" />
      <rect x="56" y="29" width="6" height="4" rx="1" fill="#eac786" />
      <path d="M59 32q-16 11 0 23 16-12 0-23Z" fill="#e8b866" />
      <path d="M59 35q-5 8 0 16" stroke="#fff1c8" />
      <path d="m99 18 2 6 6 1-5 4 1 6-4-3-5 3 1-6-4-4 6-1Z" fill="#f3d99b" />
      {/* Parcels sit along the sill, clear of the greeting. */}
      <rect x="4" y="55" width="34" height="20" rx="2" fill="#b53e47" />
      <path d="M21 55v20M4 60h34" stroke="#efc382" strokeWidth="3" />
      <path d="M21 55c-14-1-11-12-5-7l5 7c4-13 13-9 9-4-2 3-6 4-9 4Z" stroke="#efc382" strokeWidth="2" />
      <rect x="39" y="61" width="21" height="14" rx="1" fill="#e3b46c" />
      <path d="M48 61v14m-9-11h21" stroke="#832936" strokeWidth="2" />
      <path d="m80 55 1.5 4.5L86 61l-4.5 1.5L80 67l-1.5-4.5L74 61l4.5-1.5ZM137 17l1 3 3 1-3 1-1 3-1-3-3-1 3-1Z" fill="#f6dba1" />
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
        className="grid grid-cols-[clamp(3rem,14vw,10rem)_minmax(0,36rem)_clamp(3rem,14vw,10rem)] items-center justify-between gap-1 overflow-hidden border-y border-[#bc9258] bg-gradient-to-r from-[#41121d] via-[#702533] to-[#41121d] text-center text-[#fff1d5] sm:gap-4"
      >
        <ChristmasTrim />
        <p className="min-w-0 py-2 font-display text-sm font-semibold leading-tight [overflow-wrap:anywhere] sm:text-xl">
          {setting.message || "Merry Christmas from MaliHub"}
        </p>
        <ChristmasTrim mirrored />
      </aside>
    );
  }
  const label = labels[setting.season];
  const defaultMessage = setting.season === "new-year"
      ? "Happy New Year from MaliHub"
      : setting.season === "eid"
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
