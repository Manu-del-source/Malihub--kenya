"use client";

import { useEffect, useState } from "react";
import { Bell } from "lucide-react";

function decodeKey(key: string): Uint8Array<ArrayBuffer> {
  const value = atob(key.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(key.length / 4) * 4, "="));
  return Uint8Array.from(value, (ch) => ch.charCodeAt(0));
}

export function AdminPushToggle() {
  const [enabled, setEnabled] = useState(false);
  const [supported, setSupported] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return;
    setSupported(true);
    navigator.serviceWorker.getRegistration().then(async (reg) => {
      setEnabled(Boolean(await reg?.pushManager.getSubscription()));
    }).catch(() => {});
  }, []);
  async function toggle() {
    setBusy(true);
    setMessage("");
    try {
      if (!enabled && await Notification.requestPermission() !== "granted") throw new Error("Enable notifications in your browser settings.");
      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      const existing = await reg.pushManager.getSubscription();
      if (enabled && existing) {
        const response = await fetch("/api/admin/push", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: existing.endpoint }) });
        if (!response.ok) throw new Error("Couldn't disable notifications. Try again.");
        await existing.unsubscribe();
        setEnabled(false);
        setMessage("Phone alerts disabled.");
        return;
      }
      const configuration = await fetch("/api/admin/push", { cache: "no-store" });
      const { publicKey } = await configuration.json();
      if (!configuration.ok || !publicKey) throw new Error("Phone alerts are not configured yet.");
      const subscription = existing ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: decodeKey(publicKey) });
      const response = await fetch("/api/admin/push", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(subscription.toJSON()) });
      if (!response.ok) {
        if (!existing) await subscription.unsubscribe();
        throw new Error("Couldn't enable notifications. Try again.");
      }
      setEnabled(true);
      setMessage("Phone alerts enabled.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Couldn't update phone alerts.");
    } finally {
      setBusy(false);
    }
  }
  if (!supported) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" disabled={busy} onClick={toggle} className="flex items-center gap-2 rounded-full border border-border px-4 py-2 text-sm disabled:opacity-50">
        <Bell className="h-4 w-4" aria-hidden /> {busy ? "Updating…" : enabled ? "Disable phone alerts" : "Enable phone alerts"}
      </button>
      {message && <span role="status" className="text-xs text-muted-foreground">{message}</span>}
    </div>
  );
}
