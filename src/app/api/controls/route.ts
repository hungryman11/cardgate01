import { NextResponse } from "next/server";
import { getControls, updateControls } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ controls: await getControls() });
}

export async function PATCH(req: Request) {
  const body = await req.json().catch(() => ({}));
  const patch: Record<string, unknown> = {};
  if (typeof body.defaultSpendLimitUsd === "number" && body.defaultSpendLimitUsd > 0) {
    patch.defaultSpendLimitUsd = body.defaultSpendLimitUsd;
  }
  if (typeof body.approvalThresholdUsd === "number" && body.approvalThresholdUsd > 0) {
    patch.approvalThresholdUsd = body.approvalThresholdUsd;
  }
  if (Array.isArray(body.allowedCategories)) patch.allowedCategories = body.allowedCategories.map(String);
  if (typeof body.requireScreeningClear === "boolean") patch.requireScreeningClear = body.requireScreeningClear;
  if (typeof body.blockHighRisk === "boolean") patch.blockHighRisk = body.blockHighRisk;
  return NextResponse.json({ controls: await updateControls(patch) });
}
