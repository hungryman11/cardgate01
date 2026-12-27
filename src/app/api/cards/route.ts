import { NextResponse } from "next/server";
import { appendAudit, checkIssuanceGate, listCards, listTransactions, recordIssuedCard } from "@/lib/store";
import { cardsApiMode, createCardholder, issueVirtualCard } from "@/lib/adapters/vibed-cards";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ cards: listCards(), transactions: listTransactions(), adapterMode: cardsApiMode() });
}

/**
 * Issue a virtual card. COMPLIANCE GATE FIRST: if the applicant is not
 * KYC-approved, no Cards API call is made, the block is audit-logged,
 * and the caller gets a clear 403. Only then does the adapter run
 * (mock by default; sandbox when VIBED_API_KEY + VIBED_API_BASE_URL set).
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const applicantId = String(body.applicantId || "");
  if (!applicantId) return NextResponse.json({ error: "applicantId is required" }, { status: 400 });

  const gate = checkIssuanceGate(applicantId);
  if (!gate.ok) return NextResponse.json({ error: gate.error, blocked: true }, { status: 403 });

  const applicant = gate.applicant;
  const holder = await createCardholder({
    applicantId: applicant.id,
    name: applicant.name,
    email: applicant.email,
    country: applicant.country,
  });
  const issued = await issueVirtualCard({
    applicantId: applicant.id,
    providerCardholderId: holder.data.providerCardholderId,
    spendLimitUsd: typeof body.spendLimitUsd === "number" ? body.spendLimitUsd : 500,
    allowedCategories: Array.isArray(body.allowedCategories) ? body.allowedCategories.map(String) : [],
  });

  const result = recordIssuedCard({
    applicantId: applicant.id,
    providerCardId: issued.data.providerCardId,
    last4: issued.data.last4,
    spendLimitUsd: typeof body.spendLimitUsd === "number" ? body.spendLimitUsd : undefined,
    allowedCategories: Array.isArray(body.allowedCategories) ? body.allowedCategories.map(String) : undefined,
    adapterMode: issued.mode,
  });
  if ("error" in result) return NextResponse.json({ error: result.error, blocked: true }, { status: 403 });

  appendAudit(
    "card.adapter_call",
    result.card.id,
    `Cards API adapter (${issued.mode} mode): cardholder ${holder.data.providerCardholderId}, virtual card ${issued.data.providerCardId}.`,
    "System (Cards API adapter)"
  );
  return NextResponse.json({ card: result.card, adapterMode: issued.mode }, { status: 201 });
}
