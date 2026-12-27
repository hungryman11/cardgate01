"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Card, KycBadge, RiskBadge, money } from "@/components/ui";
import type { Applicant, AuditEntry, VirtualCard } from "@/lib/types";

export default function OverviewPage() {
  const [applicants, setApplicants] = useState<Applicant[]>([]);
  const [cards, setCards] = useState<VirtualCard[]>([]);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [adapterMode, setAdapterMode] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [adapterWarning, setAdapterWarning] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      fetch("/api/applicants").then((r) => r.json()).then((d) => setApplicants(d.applicants || [])),
      fetch("/api/cards").then((r) => r.json()).then((d) => { setCards(d.cards || []); setAdapterMode(d.adapterMode || "mock"); setAdapterWarning(d.adapterWarning || null); }),
      fetch("/api/audit").then((r) => r.json()).then((d) => setAudit(d.audit || [])),
    ]).finally(() => setLoading(false));
  }, []);

  const stats = [
    { label: "Applicants in KYC", value: applicants.filter((a) => ["pending", "documents", "screening"].includes(a.kycStatus)).length },
    { label: "KYC approved", value: applicants.filter((a) => a.kycStatus === "approved").length },
    { label: "Active virtual cards", value: cards.filter((c) => c.status === "active").length },
    { label: "Total card balance (demo)", value: money(cards.reduce((sum, c) => sum + c.balanceUsd, 0)) },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">CardGate overview</h1>
        <p className="mt-1 text-sm text-slate-400">
          Compliance before issuance. Cards API adapter mode: <span className="font-semibold text-accent">{loading || adapterMode === null ? "loading\u2026" : adapterMode}</span>
          {loading || adapterMode === null ? "" : adapterMode === "mock" ? " — no sandbox test key configured, no real cards or funds." : " — Vibed sandbox (vbd_test_ key), fake balance, no real cards or funds."}
        </p>
      </div>

      {adapterWarning && (
        <p className="rounded-md border border-amber-500/50 bg-amber-500/10 px-4 py-2 text-sm text-amber-300">{adapterWarning}</p>
      )}

      <div className="rounded-xl border border-accent/50 bg-accent/10 p-5">
        <p className="font-semibold text-accent">The compliance gate</p>
        <p className="mt-1 text-sm text-slate-200">
          A virtual card can only be issued to a KYC-approved applicant. Try issuing to anyone else on the{" "}
          <Link href="/dashboard/cards" className="font-semibold text-accent underline">Virtual Cards page</Link> —
          CardGate blocks it, makes no Cards API call, and audit-logs the attempt.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((s) => (
          <Card key={s.label}>
            <p className="text-sm text-slate-400">{s.label}</p>
            <p className="mt-1 text-3xl font-bold">{loading ? "\u2026" : s.value}</p>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">Applicants needing review</h2>
            <Link href="/dashboard/applicants" className="text-sm text-accent">View all</Link>
          </div>
          <ul className="space-y-3">
            {loading && <li className="text-sm text-slate-400">Loading applicants…</li>}
            {!loading && applicants.filter((a) => a.kycStatus !== "approved").slice(0, 5).map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-3 border-b border-line pb-3 last:border-0">
                <div className="min-w-0">
                  <Link href={`/dashboard/applicants/${a.id}`} className="truncate text-sm font-medium hover:text-accent">{a.name}</Link>
                  <p className="text-xs text-slate-400">{a.country} · {a.team}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <RiskBadge risk={a.risk} />
                  <KycBadge status={a.kycStatus} />
                </div>
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">Latest audit entries</h2>
            <Link href="/dashboard/audit" className="text-sm text-accent">Full audit log</Link>
          </div>
          <ul className="space-y-3">
            {loading && <li className="text-sm text-slate-400">Loading audit entries…</li>}
            {!loading && audit.slice(0, 5).map((a) => (
              <li key={a.id} className="border-b border-line pb-3 last:border-0">
                <p className="text-sm"><span className="font-medium text-accent">{a.action}</span> <span className="text-slate-400">on {a.subject}</span></p>
                <p className="text-xs text-slate-400">{a.actor} · {new Date(a.at).toLocaleString()}</p>
                <p className="mt-1 text-sm text-slate-300">{a.evidence}</p>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
