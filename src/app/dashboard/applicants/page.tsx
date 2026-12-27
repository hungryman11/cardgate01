"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Button, Card, EmptyState, KycBadge, RiskBadge } from "@/components/ui";
import type { Applicant, KycStatus } from "@/lib/types";

const STATUSES: KycStatus[] = ["pending", "documents", "screening", "approved", "rejected"];
const emptyForm = { name: "", country: "Nigeria", applicantType: "freelancer", team: "" };

export default function ApplicantsPage() {
  const [applicants, setApplicants] = useState<Applicant[]>([]);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [form, setForm] = useState(emptyForm);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    const res = await fetch("/api/applicants");
    const data = await res.json();
    setApplicants(data.applicants || []);
  }, []);

  useEffect(() => { load(); }, [load]);

  const filtered = useMemo(
    () =>
      applicants.filter((a) => {
        const matchesQuery = `${a.name} ${a.country} ${a.team}`.toLowerCase().includes(query.toLowerCase());
        const matchesStatus = statusFilter === "all" || a.kycStatus === statusFilter;
        return matchesQuery && matchesStatus;
      }),
    [applicants, query, statusFilter]
  );

  async function submitForm(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/applicants", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...form, name: form.name.includes("(fictional)") ? form.name : `${form.name} (fictional)` }),
    });
    const data = await res.json();
    setMessage(res.ok ? `Applicant created as pending — no virtual card may be issued until KYC approval. Audit entry written.` : data.error || "Could not create applicant.");
    setForm(emptyForm);
    load();
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Applicants</h1>
        <p className="mt-1 text-sm text-slate-400">
          KYC workflow: pending → documents → screening → approved or rejected. Only approved applicants can receive a virtual card.
          All applicants are fictional demo records.
        </p>
      </div>

      {message && <p className="rounded-md border border-accent/50 bg-accent/10 px-4 py-2 text-sm text-accent">{message}</p>}

      <Card>
        <h2 className="mb-3 font-semibold">New applicant (fictional)</h2>
        <form onSubmit={submitForm} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div><label>Name</label><input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Adaeze N." /></div>
          <div>
            <label>Country</label>
            <select value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })}>
              {["Nigeria", "Ghana", "Kenya", "South Africa", "Rwanda", "Uganda"].map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label>Applicant type</label>
            <select value={form.applicantType} onChange={(e) => setForm({ ...form, applicantType: e.target.value })}>
              <option value="freelancer">Freelancer</option>
              <option value="remote_team_member">Remote team member</option>
              <option value="team_admin">Team admin</option>
            </select>
          </div>
          <div><label>Team (fictional)</label><input value={form.team} onChange={(e) => setForm({ ...form, team: e.target.value })} placeholder="e.g. Example Studio (fictional)" /></div>
          <div><Button type="submit">Add applicant</Button></div>
        </form>
      </Card>

      <div className="flex flex-wrap gap-3">
        <input className="max-w-sm" placeholder="Search name, country, team..." value={query} onChange={(e) => setQuery(e.target.value)} />
        <select className="max-w-[180px]" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="all">All KYC statuses</option>
          {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState title="No applicants match" body="Try a different search, or reset the demo data from the sidebar." />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-line bg-panel">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead className="border-b border-line text-xs uppercase tracking-wide text-slate-400">
              <tr>
                <th className="px-4 py-3">Applicant</th><th className="px-4 py-3">Country</th>
                <th className="px-4 py-3">Risk</th><th className="px-4 py-3">Screening</th>
                <th className="px-4 py-3">KYC status</th><th className="px-4 py-3">Virtual card</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((a) => (
                <tr key={a.id} className="border-b border-line/60 last:border-0 hover:bg-panel2/60">
                  <td className="px-4 py-3">
                    <Link href={`/dashboard/applicants/${a.id}`} className="font-medium hover:text-accent">{a.name}</Link>
                    <p className="text-xs text-slate-400">{a.team} · {a.id}</p>
                  </td>
                  <td className="px-4 py-3 text-slate-300">{a.country}</td>
                  <td className="px-4 py-3"><RiskBadge risk={a.risk} /></td>
                  <td className="px-4 py-3 text-slate-300">
                    {a.screening.status.replace("_", " ")}
                    {a.screening.sanctionsMatchScore !== null ? ` · ${a.screening.sanctionsMatchScore}% match` : ""}
                    {a.screening.pep ? " · PEP" : ""}
                  </td>
                  <td className="px-4 py-3"><KycBadge status={a.kycStatus} /></td>
                  <td className="px-4 py-3 text-sm">
                    {a.kycStatus === "approved"
                      ? <span className="text-emerald-300">Issuance unlocked</span>
                      : <span className="text-red-300">Blocked until approved</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
