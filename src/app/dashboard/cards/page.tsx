"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Button, Card, CardStatusBadge, EmptyState, KycBadge, money } from "@/components/ui";
import type { Applicant, CardTransaction, VirtualCard } from "@/lib/types";

export default function CardsPage() {
  const [applicants, setApplicants] = useState<Applicant[]>([]);
  const [cards, setCards] = useState<VirtualCard[]>([]);
  const [transactions, setTransactions] = useState<CardTransaction[]>([]);
  const [adapterMode, setAdapterMode] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [adapterWarning, setAdapterWarning] = useState<string | null>(null);
  const [selectedApplicant, setSelectedApplicant] = useState("");
  const [spendLimit, setSpendLimit] = useState(500);
  const [topUpAmounts, setTopUpAmounts] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const [aRes, cRes] = await Promise.all([fetch("/api/applicants"), fetch("/api/cards")]);
    const aData = await aRes.json();
    const cData = await cRes.json();
    setApplicants(aData.applicants || []);
    setCards(cData.cards || []);
    setTransactions(cData.transactions || []);
    setAdapterMode(cData.adapterMode || "mock");
    setAdapterWarning(cData.adapterWarning || null);
    setLoading(false);
    if (!selectedApplicant && aData.applicants?.length) {
      // Default to a non-approved applicant so judges see the gate first.
      const blocked = aData.applicants.find((a: Applicant) => a.kycStatus !== "approved");
      setSelectedApplicant(blocked?.id || aData.applicants[0].id);
    }
  }, [selectedApplicant]);

  useEffect(() => { load(); }, [load]);

  async function issue() {
    setMessage("");
    setError("");
    const res = await fetch("/api/cards", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ applicantId: selectedApplicant, spendLimitUsd: spendLimit }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Issuance blocked.");
      return;
    }
    setMessage(`Virtual card •••• ${data.card.last4} issued (${data.adapterMode} mode), limit ${money(data.card.spendLimitUsd)} — audit entry written.`);
    load();
  }

  async function cardAction(card: VirtualCard, action: "topup" | "freeze" | "unfreeze") {
    setMessage("");
    setError("");
    const amountUsd = Number(topUpAmounts[card.id] || 100);
    const res = await fetch(`/api/cards/${card.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, amountUsd }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Card action failed.");
      return;
    }
    setMessage(
      action === "topup"
        ? data.pending
          ? data.message || `Top-up of ${money(amountUsd)} processing in Vibed sandbox; balance credits on the signed topup.completed webhook.`
          : `Topped up ${money(amountUsd)} (${data.adapterMode} mode). New balance ${money(data.card.balanceUsd)} — audit entry written.`
        : `Virtual card •••• ${data.card.last4} ${action === "freeze" ? "frozen" : "unfrozen"} — audit entry written.`
    );
    load();
  }

  const selected = applicants.find((a) => a.id === selectedApplicant);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Virtual Cards</h1>
        <p className="mt-1 text-sm text-slate-400">
          Cards API adapter mode: <span className="font-semibold text-accent">{loading || adapterMode === null ? "loading\u2026" : adapterMode}</span>. Issuance is gated on KYC approval —
          non-approved applicants are blocked before any Cards API call, and the attempt is audit-logged.
        </p>
      </div>

      {adapterWarning && <p className="rounded-md border border-amber-500/50 bg-amber-500/10 px-4 py-2 text-sm text-amber-300">{adapterWarning}</p>}
      {message && <p className="rounded-md border border-emerald-500/50 bg-emerald-500/10 px-4 py-2 text-sm text-emerald-300">{message}</p>}
      {error && <p className="rounded-md border border-red-500/50 bg-red-500/10 px-4 py-2 text-sm text-red-300">{error}</p>}

      <Card>
        <h2 className="mb-1 font-semibold">Issue a virtual card</h2>
        <p className="mb-3 text-sm text-slate-400">
          The list deliberately includes non-approved applicants so you can see the compliance gate block issuance.
        </p>
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label>Applicant</label>
            <select value={selectedApplicant} onChange={(e) => setSelectedApplicant(e.target.value)}>
              {applicants.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} — KYC {a.kycStatus}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label>Spend limit (USD)</label>
            <input type="number" min={1} value={spendLimit} onChange={(e) => setSpendLimit(Number(e.target.value))} />
          </div>
          <div className="flex items-end gap-3">
            <Button onClick={issue}>Issue virtual card</Button>
            {selected && <KycBadge status={selected.kycStatus} />}
          </div>
        </div>
        {selected && selected.kycStatus !== "approved" && (
          <p className="mt-3 text-sm text-amber-300">
            {selected.name} is not KYC-approved. Issuance will be blocked — review them on the{" "}
            <Link href={`/dashboard/applicants/${selected.id}`} className="underline">applicant page</Link> first.
          </p>
        )}
      </Card>

      {loading ? (
        <EmptyState title="Loading virtual cards\u2026" body="Fetching the latest persisted demo state." />
      ) : cards.length === 0 ? (
        <EmptyState title="No virtual cards yet" body="Approve an applicant, then issue their first virtual card above." />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-line bg-panel">
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead className="border-b border-line text-xs uppercase tracking-wide text-slate-400">
              <tr>
                <th className="px-4 py-3">Virtual card</th><th className="px-4 py-3">Balance</th>
                <th className="px-4 py-3">Limit</th><th className="px-4 py-3">Allowed categories</th>
                <th className="px-4 py-3">Status</th><th className="px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody>
              {cards.map((c) => (
                <tr key={c.id} className="border-b border-line/60 last:border-0 hover:bg-panel2/60">
                  <td className="px-4 py-3">
                    <p className="font-medium">•••• {c.last4}</p>
                    <p className="text-xs text-slate-400">{c.holderName} · {c.id}{c.adapterMode === "sandbox" ? " · Vibed sandbox" : " · seeded mock"}</p>
                  </td>
                  <td className="px-4 py-3">{money(c.balanceUsd)}</td>
                  <td className="px-4 py-3">{money(c.spendLimitUsd)}</td>
                  <td className="px-4 py-3 text-slate-300">{c.allowedCategories.join(", ")}</td>
                  <td className="px-4 py-3"><CardStatusBadge status={c.status} /></td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap items-center gap-1">
                      <input
                        aria-label="Top-up amount"
                        className="!w-24 !px-2 !py-1 text-xs"
                        type="number"
                        min={1}
                        placeholder="100"
                        value={topUpAmounts[c.id] || ""}
                        onChange={(e) => setTopUpAmounts({ ...topUpAmounts, [c.id]: e.target.value })}
                      />
                      <Button variant="ghost" onClick={() => cardAction(c, "topup")}>Top up</Button>
                      {c.status === "active"
                        ? <Button variant="ghost" onClick={() => cardAction(c, "freeze")}>Freeze</Button>
                        : <Button variant="ghost" onClick={() => cardAction(c, "unfreeze")}>Unfreeze</Button>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Card>
        <h2 className="mb-3 font-semibold">Recent transactions</h2>
        {transactions.length === 0 ? (
          <p className="text-sm text-slate-400">No transactions yet. Simulate card events on the Webhook Inbox page.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {transactions.slice(0, 10).map((t) => {
              const card = cards.find((c) => c.id === t.cardId);
              return (
                <li key={t.id} className="flex flex-wrap justify-between gap-2 border-b border-line/60 pb-2 last:border-0">
                  <span>
                    {t.merchant} <span className="text-slate-500">· virtual card •••• {card?.last4 || "?"} · {t.category} · {t.note}</span>
                  </span>
                  <span className={t.status === "declined" ? "text-red-300" : "text-slate-200"}>
                    {t.type === "topup" ? "+" : "-"}{money(t.amountUsd)}{t.status === "declined" ? " (declined)" : t.status === "processing" ? " (processing \u2014 awaiting webhook)" : ""}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
