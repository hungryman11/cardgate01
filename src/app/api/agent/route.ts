import { NextResponse } from "next/server";
import { site } from "@/site.config";

export const dynamic = "force-dynamic";

/** GET /api/agent — public agent identity for CardGate (demo). */
export async function GET() {
  return NextResponse.json({
    agent: {
      name: `${site.name} Compliance Agent`,
      version: "0.1.0-demo",
      description: site.description,
      operator: "GAITECH Technology Services (hackathon demo)",
      jurisdictions: ["Demo — fictional applicants"],
      capabilities: [
        { id: "explain-screening-flag", description: "Explain a sanctions/PEP screening flag and the disambiguation path." },
        { id: "draft-review-note", description: "Draft a KYC review note for human edit and approval." },
        { id: "explain-card-controls", description: "Explain spend limits, merchant categories and decline reasons." },
      ],
      evidenceSources: ["Internal policy library (fictional demo)", "Programme controls (demo)"],
      limits: [
        "Not legal or regulatory advice.",
        "No applicant or card data exposed.",
        "AI never approves applicants or issues virtual cards; named human approval required.",
      ],
      endpoints: {
        identity: "GET /api/agent",
        query: "POST /api/agent/query  { \"question\": \"...\" }",
      },
      humanEscalation: "Escalations route to the compliance lead and are written to the audit log.",
    },
  });
}
