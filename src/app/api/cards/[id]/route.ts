import { NextResponse } from "next/server";
import { appendAudit, applyTopUp, listCards, recordPendingTopUp, recordWebhook, setCardFrozen } from "@/lib/store";
import { adapterStatus, freezeCard, simulateSandboxTransaction, topUp, VibedApiError } from "@/lib/adapters/vibed-cards";

export const dynamic = "force-dynamic";

/**
 * Card actions:
 *  { action: "topup", amountUsd } | { action: "freeze" } |
 *  { action: "unfreeze" } |
 *  { action: "simulate-purchase", amountUsd, merchant, outcome, category }
 *
 * Sandbox mode: real Vibed calls only for sandbox-issued cards
 * (pp_test_…). Seeded demo cards stay local-only, so a judge clicking
 * top-up on a seed card never produces a provider 404. Sandbox top-ups
 * answer "processing" and credit on the topup.completed webhook.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const card = listCards().find((c) => c.id === id);
  if (!card) return NextResponse.json({ error: "virtual card not found" }, { status: 404 });

  const status = adapterStatus();
  const isSandboxCard = status.mode === "sandbox" && card.providerCardId.startsWith("pp_test_");

  try {
    if (body.action === "topup") {
      const amountUsd = Number(body.amountUsd);
      if (!(amountUsd > 0)) return NextResponse.json({ error: "amountUsd must be positive" }, { status: 400 });
      if (card.status !== "active") return NextResponse.json({ error: `Cannot top up a ${card.status} virtual card.` }, { status: 422 });

      if (isSandboxCard) {
        const result = await topUp({ providerCardId: card.providerCardId, amountUsd });
        if (result.data.status === "processing") {
          const pending = recordPendingTopUp(id, amountUsd, "Vibed sandbox");
          if ("error" in pending) return NextResponse.json({ error: pending.error }, { status: 422 });
          return NextResponse.json({
            card: pending.card,
            adapterMode: result.mode,
            pending: true,
            message: "Top-up processing in Vibed sandbox; balance credits when the topup.completed webhook arrives.",
          });
        }
        const applied = applyTopUp(id, amountUsd, "Vibed sandbox (completed)");
        if ("error" in applied) return NextResponse.json({ error: applied.error }, { status: 422 });
        return NextResponse.json({ card: applied.card, adapterMode: result.mode });
      }

      const applied = applyTopUp(id, amountUsd, status.mode === "sandbox" ? "demo store (seeded card, not in sandbox)" : "Cards API adapter (mock mode)");
      if ("error" in applied) return NextResponse.json({ error: applied.error }, { status: 422 });
      return NextResponse.json({ card: applied.card, adapterMode: status.mode });
    }

    if (body.action === "freeze" || body.action === "unfreeze") {
      const freeze = body.action === "freeze";
      if (isSandboxCard) await freezeCard({ providerCardId: card.providerCardId, freeze });
      const applied = setCardFrozen(id, freeze, isSandboxCard ? "Vibed sandbox" : `Cards API adapter (${status.mode} mode)`);
      if ("error" in applied) return NextResponse.json({ error: applied.error }, { status: 422 });
      return NextResponse.json({ card: applied.card, adapterMode: status.mode });
    }

    if (body.action === "simulate-purchase") {
      const amountUsd = Number(body.amountUsd);
      const merchant = String(body.merchant || "Sandbox merchant");
      const outcome = body.outcome === "declined" ? "declined" : "approved";
      const category = typeof body.category === "string" ? body.category : undefined;
      if (!(amountUsd > 0)) return NextResponse.json({ error: "amountUsd must be positive" }, { status: 400 });

      if (isSandboxCard) {
        await simulateSandboxTransaction({ providerCardId: card.providerCardId, amountUsd, merchant, outcome });
        appendAudit(
          "card.sandbox_transaction_simulated",
          card.id,
          `Simulated sandbox purchase $${amountUsd} at ${merchant} (${outcome}); balance/audit update on the card.transaction webhook.`,
          "System (Cards API adapter)"
        );
        return NextResponse.json({
          card,
          adapterMode: status.mode,
          pending: true,
          message: "Sandbox purchase simulated; the card.transaction webhook will update balance and audit log.",
        });
      }

      // Mock / seeded card: apply through the same webhook logic locally.
      recordWebhook("demo-simulate", {
        type: outcome === "declined" ? "card.transaction.declined" : "card.transaction.succeeded",
        cardId: card.id,
        amountUsd,
        merchant,
        category,
        demoSimulate: true,
      });
      const updated = listCards().find((c) => c.id === id);
      return NextResponse.json({ card: updated, adapterMode: status.mode });
    }

    return NextResponse.json({ error: "action must be topup, freeze, unfreeze or simulate-purchase" }, { status: 400 });
  } catch (err) {
    if (err instanceof VibedApiError) {
      appendAudit("card.adapter_error", card.id, `Cards API sandbox action failed (${err.code}, HTTP ${err.status}): ${err.message}`, "System (Cards API adapter)");
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status >= 400 && err.status < 600 ? err.status : 502 });
    }
    throw err;
  }
}
