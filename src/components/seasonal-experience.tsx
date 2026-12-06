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
  const label = labels[setting.season];
  const defaultMessage = setting.season === "christmas"
    ? "MaliHub wishes you a Merry Christmas"
    : setting.season === "new-year"
      ? "Happy New Year from MaliHub"
      : setting.season === "eid"
        ? "Eid Mubarak from MaliHub"
        : "Seasonal deals are live on MaliHub";

  return (
    <div className="seasonal-ribbon fixed inset-x-0 top-0 z-[80] flex min-h-9 items-center justify-center gap-2 px-4 py-2 text-center text-xs font-semibold backdrop-blur-md sm:text-sm">
      <span aria-hidden>{setting.season === "christmas" ? "✦" : setting.season === "eid" ? "☾" : "✧"}</span>
      <span>{setting.message || defaultMessage}</span>
      <span className="sr-only">{label} seasonal theme active</span>
    </div>
  );
}
