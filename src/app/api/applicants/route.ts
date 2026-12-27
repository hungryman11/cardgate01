import { NextResponse } from "next/server";
import { createApplicant, listApplicants } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ applicants: await listApplicants() });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  if (!body.name || !body.country) {
    return NextResponse.json({ error: "name and country are required" }, { status: 400 });
  }
  const applicant = await createApplicant({
    name: String(body.name),
    email: body.email ? String(body.email) : undefined,
    country: String(body.country),
    applicantType: body.applicantType,
    team: body.team ? String(body.team) : undefined,
  });
  return NextResponse.json({ applicant }, { status: 201 });
}
