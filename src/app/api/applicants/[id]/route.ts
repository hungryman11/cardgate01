import { NextResponse } from "next/server";
import { getApplicant, listCardsAndTransactions, updateApplicant } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const applicant = await getApplicant(id);
  if (!applicant) return NextResponse.json({ error: "applicant not found" }, { status: 404 });
  const snapshot = await listCardsAndTransactions();
  const cards = snapshot.cards.filter((c) => c.applicantId === id);
  const transactions = snapshot.transactions.filter((t) => cards.some((c) => c.id === t.cardId));
  return NextResponse.json({ applicant, cards, transactions });
}

/** Human KYC workflow/decision updates. AI never calls this. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const result = await updateApplicant(id, body);
  if ("error" in result) {
    const status = result.error === "applicant not found" ? 404 : 422;
    return NextResponse.json({ error: result.error }, { status });
  }
  return NextResponse.json({ applicant: result.applicant });
}
