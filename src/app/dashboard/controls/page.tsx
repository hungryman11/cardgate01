"use client";

import { useEffect, useState } from "react";
import { Button, Card } from "@/components/ui";
import { MERCHANT_CATEGORIES, type ProgrammeControls } from "@/lib/types";

export default function ControlsPage() {
  const [controls, setControls] = useState<ProgrammeControls | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/controls").then((r) => r.json()).then((d) => setControls(d.controls));
  }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!controls) return;
    setMessage("");
    setError("");
    const res = await fetch("/api/controls", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(controls),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Could not save controls.");
      return;
    }
    setControls(data.controls);
    setMessage("Programme controls saved — audit entry written. New virtual cards inherit these defaults.");
  }

  if (!controls) return <p className="text-sm text-slate-400">Loading controls...</p>;

  function toggleCategory(category: string) {
    if (!controls) return;
    const allowed = controls.allowedCategories.includes(category)
      ? controls.allowedCategories.filter((c) => c !== category)
      : [...controls.allowedCategories, category];
    setControls({ ...controls, allowedCategories: allowed });
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Programme Controls</h1>
        <p className="mt-1 text-sm text-slate-400">
          Defaults applied to every new virtual card. Changes are audit-logged with the full policy snapshot.
        </p>
      </div>

      {message && <p className="rounded-md border border-emerald-500/50 bg-emerald-500/10 px-4 py-2 text-sm text-emerald-300">{message}</p>}
      {error && <p className="rounded-md border border-red-500/50 bg-red-500/10 px-4 py-2 text-sm text-red-300">{error}</p>}

      <form onSubmit={save} className="space-y-4">
        <Card>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label>Default spend limit per virtual card (USD)</label>
              <input
                type="number" min={1} value={controls.defaultSpendLimitUsd}
                onChange={(e) => setControls({ ...controls, defaultSpendLimitUsd: Number(e.target.value) })}
              />
            </div>
            <div>
              <label>Approval threshold (USD)</label>
              <input
                type="number" min={1} value={controls.approvalThresholdUsd}
                onChange={(e) => setControls({ ...controls, approvalThresholdUsd: Number(e.target.value) })}
              />
              <p className="mt-1 text-xs text-slate-500">Decisions/top-ups above this need a named approver note.</p>
            </div>
          </div>
        </Card>

        <Card>
          <h2 className="mb-3 font-semibold">Allowed merchant categories</h2>
          <div className="flex flex-wrap gap-2">
            {MERCHANT_CATEGORIES.map((category) => {
              const active = controls.allowedCategories.includes(category);
              return (
                <button
                  key={category}
                  type="button"
                  onClick={() => toggleCategory(category)}
                  className={`rounded-full border px-3 py-1.5 text-sm ${
                    active ? "border-accent/60 bg-accent/10 text-accent" : "border-line bg-panel2 text-slate-400"
                  }`}
                >
                  {active ? "✓ " : ""}{category}
                </button>
              );
            })}
          </div>
          <p className="mt-3 text-xs text-slate-500">
            Transactions outside allowed categories are declined and audit-logged. Cash-like / Crypto is excluded by default.
          </p>
        </Card>

        <Card>
          <h2 className="mb-3 font-semibold">Compliance gate rules</h2>
          <div className="space-y-3 text-sm">
            <label className="!mb-0 flex cursor-pointer items-center gap-3 normal-case tracking-normal text-slate-200">
              <input
                type="checkbox" className="!w-auto" checked={controls.requireScreeningClear}
                onChange={(e) => setControls({ ...controls, requireScreeningClear: e.target.checked })}
              />
              Require clear sanctions/PEP screening before applicant approval
            </label>
            <label className="!mb-0 flex cursor-pointer items-center gap-3 normal-case tracking-normal text-slate-200">
              <input
                type="checkbox" className="!w-auto" checked={controls.blockHighRisk}
                onChange={(e) => setControls({ ...controls, blockHighRisk: e.target.checked })}
              />
              Block high-risk applicants from virtual card issuance
            </label>
            <p className="text-xs text-slate-500">
              The core gate cannot be switched off: a virtual card is never issued to a non-KYC-approved applicant.
            </p>
          </div>
        </Card>

        <Button type="submit">Save controls</Button>
      </form>
    </div>
  );
}
