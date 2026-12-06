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

function Garland() {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 100 28" className="h-7 w-full max-w-28" fill="none">
      <path d="M0 4 Q50 32 100 4" stroke="#b98b53" />
      <g stroke="#e8bf83" strokeWidth="1.5">
        <path d="M15 11v5m35 2v4m35-11v5" />
      </g>
      <g fill="#f3cf85"><circle cx="15" cy="18" r="3" /><circle cx="85" cy="18" r="3" /></g>
      <circle cx="50" cy="24" r="3" fill="#fff2cb" />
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
      <aside aria-label="Christmas at MaliHub" className="seasonal-ribbon grid grid-cols-[2rem_minmax(0,auto)_2rem] items-center justify-center gap-2 px-3 py-1.5 text-center sm:grid-cols-[7rem_minmax(0,36rem)_7rem] sm:gap-6">
        <Garland />
        <p className="break-words text-xs font-semibold sm:text-sm">{setting.message || "Merry Christmas from MaliHub"}</p>
        <Garland />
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
