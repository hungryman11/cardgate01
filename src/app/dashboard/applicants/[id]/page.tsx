"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Button, Card, CardStatusBadge, KycBadge, RiskBadge, money } from "@/components/ui";
import type { Applicant, CardTransaction, KycStatus, VirtualCard } from "@/lib/types";

const CHECKLIST_LABELS: { key: keyof Applicant["checklist"]; label: string }[] = [
  { key: "governmentId", label: "Government ID verified" },
  { key: "proofOfAddress", label: "Proof of address verified" },
  { key: "selfieLiveness", label: "Selfie / liveness check passed" },
  { key: "sourceOfFunds", label: "Source of funds evidenced" },
];

const NEXT_STEP: Partial<Record<KycStatus, { status: KycStatus; label: string }>> = {
  pending: { status: "documents", label: "Start document review" },
  documents: { status: "screening", label: "Complete documents & run screening" },
};

export default function ApplicantDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const [id, setId] = useState("");
  const [applicant, setApplicant] = useState<Applicant | null>(null);
  const [cards, setCards] = useState<VirtualCard[]>([]);
  const [transactions, setTransactions] = useState<CardTransaction[]>([]);
  const [note, setNote] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async (applicantId: string) => {
    const res = await fetch(`/api/applicants/${applicantId}`);
    const data = await res.json();
    if (res.ok) {
      setApplicant(data.applicant);
      setCards(data.cards || []);
      setTransactions(data.transactions || []);
      setNote(data.applicant.decisionNote || "");
    } else {
      setError(data.error || "Applicant not found.");
    }
  }, []);

  useEffect(() => {
    params.then(({ id: applicantId }) => {
      setId(applicantId);
      load(applicantId);
    });
  }, [params, load]);

  async function patch(body: Record<string, unknown>, successMessage: string) {
    setMessage("");
    setError("");
    const res = await fetch(`/api/applicants/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Update failed.");
      return;
    }
    setMessage(successMessage);
    load(id);
  }

  async function issueCard() {
    setMessage("");
    setError("");
    const res = await fetch("/api/cards", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ applicantId: id }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Issuance blocked.");
      return;
    }
    setMessage(`Virtual card •••• ${data.card.last4} issued (${data.adapterMode} mode) — audit entry written.`);
    load(id);
  }

  if (!applicant) {
    return <p className="text-sm text-slate-400">{error || "Loading applicant..."}</p>;
  }

  const next = NEXT_STEP[applicant.kycStatus];

  return (
    <div className="space-y-6">
      <div>
        <Link href="/dashboard/applicants" className="text-sm text-accent">← All applicants</Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold">{applicant.name}</h1>
          <KycBadge status={applicant.kycStatus} />
          <RiskBadge risk={applicant.risk} />
        </div>
        <p className="mt-1 text-sm text-slate-400">
          {applicant.country} · {applicant.applicantType.replaceAll("_", " ")} · {applicant.team} · {applicant.id}
        </p>
      </div>

      {message && <p className="rounded-md border border-emerald-500/50 bg-emerald-500/10 px-4 py-2 text-sm text-emerald-300">{message}</p>}
      {error && <p className="rounded-md border border-red-500/50 bg-red-500/10 px-4 py-2 text-sm text-red-300">{error}</p>}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="mb-3 font-semibold">KYC checklist</h2>
          <ul className="space-y-3">
            {CHECKLIST_LABELS.map(({ key, label }) => (
              <li key={key} className="flex items-center justify-between gap-3">
                <span className="text-sm text-slate-200">{label}</span>
                <button
                  onClick={() => patch({ checklist: { [key]: !applicant.checklist[key] } }, "Checklist updated — audit entry written.")}
                  className={`rounded-full border px-3 py-1 text-xs font-medium ${
                    applicant.checklist[key]
                      ? "border-emerald-500/50 bg-emerald-500/10 text-emerald-300"
                      : "border-line bg-panel2 text-slate-400"
                  }`}
                >
                  {applicant.checklist[key] ? "Verified" : "Missing — click to verify"}
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-xs text-slate-500">Approval is blocked until every item is verified.</p>
        </Card>

        <Card>
          <h2 className="mb-3 font-semibold">Sanctions / PEP screening (mock)</h2>
          <p className="text-sm text-slate-200">
            Status: <span className="font-semibold">{applicant.screening.status.replace("_", " ")}</span>
            {applicant.screening.sanctionsMatchScore !== null && <> · sanctions match {applicant.screening.sanctionsMatchScore}%</>}
            {applicant.screening.pep && <> · PEP indicator</>}
          </p>
          <p className="mt-2 text-sm text-slate-300">{applicant.screening.summary}</p>
          {applicant.screening.screenedAt && (
            <p className="mt-2 text-xs text-slate-500">Screened {new Date(applicant.screening.screenedAt).toLocaleString()}</p>
          )}
          <p className="mt-4 text-xs text-slate-500">
            Need help reading a flag? Ask the <Link href="/dashboard/assistant" className="text-accent">AI Assistant</Link> —
            it explains, a human decides.
          </p>
        </Card>
      </div>

      <Card>
        <h2 className="mb-3 font-semibold">Human decision</h2>
        <label>Decision note / evidence</label>
        <textarea
          rows={3}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Why is this applicant approved or rejected? What evidence supports it?"
        />
        <div className="mt-4 flex flex-wrap gap-2">
          {next && (
            <Button variant="ghost" onClick={() => patch({ kycStatus: next.status, decisionNote: note }, `Moved to ${next.status} — audit entry written.`)}>
              {next.label}
            </Button>
          )}
          {applicant.kycStatus !== "approved" && (
            <Button onClick={() => patch({ kycStatus: "approved", decisionNote: note }, "Applicant approved — virtual card issuance unlocked. Audit entry written.")}>
              Approve applicant
            </Button>
          )}
          {applicant.kycStatus !== "rejected" && (
            <Button variant="danger" onClick={() => patch({ kycStatus: "rejected", decisionNote: note }, "Applicant rejected — no virtual card may be issued. Audit entry written.")}>
              Reject applicant
            </Button>
          )}
          <Button variant="ghost" onClick={() => patch({ decisionNote: note }, "Decision note saved — audit entry written.")}>
            Save note only
          </Button>
        </div>
        {applicant.decisionNote && <p className="mt-3 text-sm text-slate-400">Recorded note: {applicant.decisionNote}</p>}
      </Card>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold">Virtual cards</h2>
            <p className="mt-1 text-sm text-slate-400">
              {applicant.kycStatus === "approved"
                ? "KYC approved — issuance unlocked."
                : `Compliance gate: issuance is blocked while KYC status is "${applicant.kycStatus}". Try it — the block is audit-logged and no Cards API call is made.`}
            </p>
          </div>
          <Button onClick={issueCard}>Issue virtual card</Button>
        </div>
        {cards.length === 0 ? (
          <p className="mt-4 text-sm text-slate-400">No virtual cards issued to this applicant yet.</p>
        ) : (
          <ul className="mt-4 space-y-3">
            {cards.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3 last:border-0">
                <div>
                  <p className="text-sm font-medium">Virtual card •••• {c.last4}</p>
                  <p className="text-xs text-slate-400">Limit {money(c.spendLimitUsd)} · {c.allowedCategories.join(", ")}</p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-sm">{money(c.balanceUsd)}</span>
                  <CardStatusBadge status={c.status} />
                </div>
              </li>
            ))}
          </ul>
        )}
        {transactions.length > 0 && (
          <>
            <h3 className="mt-5 font-semibold">Transactions</h3>
            <ul className="mt-2 space-y-2 text-sm">
              {transactions.map((t) => (
                <li key={t.id} className="flex flex-wrap justify-between gap-2 border-b border-line/60 pb-2 last:border-0">
                  <span>{t.merchant} <span className="text-slate-500">· {t.category} · {t.note}</span></span>
                  <span className={t.status === "declined" ? "text-red-300" : "text-slate-200"}>
                    {t.type === "topup" ? "+" : "-"}{money(t.amountUsd)} {t.status === "declined" ? "(declined)" : ""}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>
    </div>
  );
}
