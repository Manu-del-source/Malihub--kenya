"use client";
import { useActionState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";

export type Outcome = { error?: string; message?: string };
export function SettlementForm({
  submit,
  label,
  fields = {},
  confirm,
  children,
}: {
  submit: (previous: Outcome, data: FormData) => Promise<Outcome>;
  label: string;
  fields?: Record<string, string | number>;
  confirm?: string;
  children?: ReactNode;
}) {
  const [result, action, busy] = useActionState(submit, {});
  return (
    <form action={action} className="flex flex-wrap items-center gap-3 text-sm">
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {children}
      {confirm && (
        <label className="flex max-w-lg items-start gap-2 text-sm">
          <input className="mt-1" type="checkbox" name="confirmed" required />
          {confirm}
        </label>
      )}
      <Button type="submit" disabled={busy}>
        {busy ? "Saving…" : label}
      </Button>
      {result.error && (
        <p role="alert" className="w-full text-red-600">
          {result.error}
        </p>
      )}
      {result.message && (
        <p role="status" className="w-full">
          {result.message}
        </p>
      )}
    </form>
  );
}
