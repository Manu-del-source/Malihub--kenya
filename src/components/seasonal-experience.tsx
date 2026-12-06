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

function ChristmasDecorations() {
  return (
    <div className="christmas-wonderland" aria-hidden="true">
      <div className="christmas-snow christmas-snow-back" />
      <div className="christmas-snow christmas-snow-front" />
      <div className="christmas-garland">
        <svg viewBox="0 0 1440 92" preserveAspectRatio="none">
          <path d="M-10 4 C180 88 300 88 480 38 S780 0 960 42 S1260 90 1450 8" />
          {Array.from({ length: 22 }, (_, index) => {
            const x = 18 + index * 67;
            const y = 11 + Math.sin(index * 0.72) * 29 + (index % 3) * 7;
            return <g key={index} transform={`translate(${x} ${y})`}><path className="light-wire" d="M0 -5 v5" /><circle className={`christmas-bulb bulb-${index % 4}`} r="4.2" cy="4" /></g>;
          })}
        </svg>
      </div>
      <div className="christmas-corner-decor christmas-corner-left"><span>✦</span><span>❄</span><span>✧</span></div>
      <div className="christmas-corner-decor christmas-corner-right"><span>✧</span><span>❄</span><span>✦</span></div>
      <div className="christmas-gift-stack"><span className="gift gift-one">🎁</span><span className="gift gift-two">🎄</span><span className="gift gift-three">🎁</span></div>
    </div>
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
  const label = labels[setting.season];
  const defaultMessage = setting.season === "christmas"
    ? "MaliHub wishes you a Merry Christmas"
    : setting.season === "new-year"
      ? "Happy New Year from MaliHub"
      : setting.season === "eid"
        ? "Eid Mubarak from MaliHub"
        : "Seasonal deals are live on MaliHub";

  return (
    <>
      {setting.season === "christmas" && <ChristmasDecorations />}
      <div className="seasonal-ribbon fixed inset-x-0 top-0 z-[80] flex min-h-9 items-center justify-center gap-2 px-4 py-2 text-center text-xs font-semibold backdrop-blur-md sm:text-sm">
        <span aria-hidden>{setting.season === "christmas" ? "✦" : setting.season === "eid" ? "☾" : "✧"}</span>
        <span>{setting.message || defaultMessage}</span>
        <span className="sr-only">{label} seasonal theme active</span>
      </div>
    </>
  );
}
