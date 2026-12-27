import { NextResponse } from "next/server";
import { applyTopUp, listCards, setCardFrozen } from "@/lib/store";
import { freezeCard, topUp } from "@/lib/adapters/vibed-cards";

export const dynamic = "force-dynamic";

/**
 * Card actions: { action: "topup", amountUsd } | { action: "freeze" } |
 * { action: "unfreeze" }. Adapter runs first (mock/sandbox), then the
 * demo store applies the effect and audit-logs it.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const card = listCards().find((c) => c.id === id);
  if (!card) return NextResponse.json({ error: "virtual card not found" }, { status: 404 });

  if (body.action === "topup") {
    const amountUsd = Number(body.amountUsd);
    if (!(amountUsd > 0)) return NextResponse.json({ error: "amountUsd must be positive" }, { status: 400 });
    const result = await topUp({ providerCardId: card.providerCardId, amountUsd });
    const applied = applyTopUp(id, amountUsd, `Cards API adapter (${result.mode} mode)`);
    if ("error" in applied) return NextResponse.json({ error: applied.error }, { status: 422 });
    return NextResponse.json({ card: applied.card, adapterMode: result.mode });
  }

  if (body.action === "freeze" || body.action === "unfreeze") {
    const freeze = body.action === "freeze";
    const result = await freezeCard({ providerCardId: card.providerCardId, freeze });
    const applied = setCardFrozen(id, freeze, `Cards API adapter (${result.mode} mode)`);
    if ("error" in applied) return NextResponse.json({ error: applied.error }, { status: 422 });
    return NextResponse.json({ card: applied.card, adapterMode: result.mode });
  }

  return NextResponse.json({ error: "action must be topup, freeze or unfreeze" }, { status: 400 });
}
