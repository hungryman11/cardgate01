import { NextResponse } from "next/server";
import { appendAudit, recordWebhook } from "@/lib/store";
import { verifyWebhookSignature, webhookSecretConfigured } from "@/lib/adapters/vibed-cards";

export const dynamic = "force-dynamic";

/**
 * POST /api/webhooks/[source]
 *
 * Real Vibed deliveries go to /api/webhooks/vibed (set that URL in the
 * Vibed dashboard). When VIBED_WEBHOOK_SECRET is configured, the
 * X-Vibed-Signature header (hex HMAC-SHA256 of the raw body) MUST verify
 * or the delivery is rejected 401 and audit-logged. Unsigned deliveries
 * are accepted only on the explicit demo/simulate path
 * (source "demo-simulate" with {demoSimulate:true} in the payload),
 * which only ever touches fictional demo data.
 */
export async function POST(req: Request, { params }: { params: Promise<{ source: string }> }) {
  const { source } = await params;
  const rawBody = await req.text();
  let payload: Record<string, unknown> = {};
  try {
    payload = JSON.parse(rawBody || "{}") as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "invalid JSON" }, { status: 400 });
  }

  const signature = req.headers.get("x-vibed-signature");
  const isDemoSimulate = source === "demo-simulate" && payload.demoSimulate === true;

  if (!isDemoSimulate && webhookSecretConfigured()) {
    if (!verifyWebhookSignature(rawBody, signature)) {
      await appendAudit(
        "webhook.signature_rejected",
        source,
        `Rejected unsigned/invalidly-signed webhook delivery to /api/webhooks/${source}. No effects applied.`,
        "System (webhook)"
      );
      return NextResponse.json({ error: "invalid webhook signature" }, { status: 401 });
    }
    const event = await recordWebhook(source, payload, { verified: true });
    return NextResponse.json({ received: true, eventId: event.id, duplicate: Boolean(event.duplicate) });
  }

  // Demo simulate path, or secret not configured yet (pre-wiring): accept
  // but record as unverified so the audit trail is honest about it.
  const event = await recordWebhook(source, payload, { verified: false });
  return NextResponse.json(
    { received: true, eventId: event.id, duplicate: Boolean(event.duplicate), verified: false },
    { status: 202 }
  );
}
