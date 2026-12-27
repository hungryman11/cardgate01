import { NextResponse } from "next/server";
import { appendAudit, checkIssuanceGate, listCardsAndTransactions, recordIssuedCard } from "@/lib/store";
import { adapterStatus, createCardholder, issueVirtualCard, VibedApiError } from "@/lib/adapters/vibed-cards";

export const dynamic = "force-dynamic";

export async function GET() {
  const status = adapterStatus();
  const snapshot = await listCardsAndTransactions();
  return NextResponse.json({
    cards: snapshot.cards,
    transactions: snapshot.transactions,
    adapterMode: status.mode,
    adapterWarning: status.warning,
  });
}

/**
 * Issue a virtual card. COMPLIANCE GATE FIRST: if the applicant is not
 * KYC-approved, no Cards API call is made, the block is audit-logged,
 * and the caller gets a clear 403. Only then does the adapter run
 * (mock by default; Vibed sandbox with a vbd_test_ key; live keys refused).
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const applicantId = String(body.applicantId || "");
  if (!applicantId) return NextResponse.json({ error: "applicantId is required" }, { status: 400 });

  const gate = await checkIssuanceGate(applicantId);
  if (!gate.ok) return NextResponse.json({ error: gate.error, blocked: true }, { status: 403 });

  const applicant = gate.applicant;
  try {
    const holder = await createCardholder({
      applicantId: applicant.id,
      name: applicant.name,
      email: applicant.email,
      country: applicant.country,
    });
    const issued = await issueVirtualCard({
      applicantId: applicant.id,
      providerCardholderId: holder.data.providerCardholderId,
      name: applicant.name,
      email: applicant.email,
      spendLimitUsd: typeof body.spendLimitUsd === "number" ? body.spendLimitUsd : 500,
      allowedCategories: Array.isArray(body.allowedCategories) ? body.allowedCategories.map(String) : [],
    });

    const result = await recordIssuedCard({
      applicantId: applicant.id,
      providerCardId: issued.data.providerCardId,
      last4: issued.data.last4,
      spendLimitUsd: typeof body.spendLimitUsd === "number" ? body.spendLimitUsd : undefined,
      allowedCategories: Array.isArray(body.allowedCategories) ? body.allowedCategories.map(String) : undefined,
      adapterMode: issued.mode,
      providerStatus: issued.data.status,
    });
    if ("error" in result) return NextResponse.json({ error: result.error, blocked: true }, { status: 403 });

    await appendAudit(
      "card.adapter_call",
      result.card.id,
      `Cards API adapter (${issued.mode} mode): client_ref ${applicant.id}, virtual card ${issued.data.providerCardId}, provider status ${issued.data.status}.`,
      "System (Cards API adapter)"
    );
    return NextResponse.json({ card: result.card, adapterMode: issued.mode }, { status: 201 });
  } catch (err) {
    if (err instanceof VibedApiError) {
      await appendAudit("card.adapter_error", applicant.id, `Cards API sandbox issuance failed (${err.code}, HTTP ${err.status}): ${err.message}`, "System (Cards API adapter)");
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status >= 400 && err.status < 600 ? err.status : 502 });
    }
    throw err;
  }
}
