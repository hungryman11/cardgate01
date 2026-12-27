/**
 * Provider-agnostic AI layer, re-scoped for CardGate.
 *
 * Demo mode: deterministic MOCK replies — no API key needed.
 * The assistant explains screening flags and drafts review notes.
 * It NEVER approves an applicant, rejects an applicant, or issues a
 * virtual card: suggested actions require human approval and are
 * written to the audit log either way.
 */

export interface AssistantReply {
  answer: string;
  classification: string;
  citations: string[];
  suggestedAction: { label: string; subject: string; evidence: string } | null;
  provider: string;
}

function provider(): string {
  return process.env.AI_PROVIDER || "mock";
}

function mockReply(prompt: string): AssistantReply {
  const p = prompt.toLowerCase();
  if (p.includes("sanction") || p.includes("screening") || p.includes("flag") || p.includes("pep")) {
    return {
      answer:
        "Explaining the flag: a fuzzy sanctions name match (for example 82% for Zainab K. in the demo data) is not a confirmed match. Disambiguate with date of birth, nationality and document details, record the rationale, and keep the applicant in screening — no virtual card can be issued — until a named reviewer clears or rejects with evidence. A PEP indicator raises the risk level and normally needs source-of-funds evidence plus senior approval.",
      classification: "Screening review",
      citations: ["Internal policy: Screening & Alert Handling v1 (fictional)", "Applicant screening record (demo)"],
      suggestedAction: {
        label: "Keep app-003 in screening and request disambiguation evidence",
        subject: "app-003",
        evidence: "AI explanation: 82% fuzzy sanctions match needs DOB/nationality disambiguation before any approval decision.",
      },
      provider: "mock",
    };
  }
  if (p.includes("review note") || p.includes("draft") || p.includes("approve") || p.includes("decision")) {
    return {
      answer:
        "Draft review note (for human edit and approval): \"KYC checklist complete; sanctions/PEP screening clear; risk assessed as low/medium based on country, applicant type and requested limit. Recommend approval for a virtual card within programme default controls, with merchant categories restricted and top-ups above the approval threshold requiring a named approver.\" Edit the facts to the actual applicant before approving — the decision and its evidence are yours, not the AI's.",
      classification: "Review note draft",
      citations: ["Internal policy: Customer Due Diligence v1 (fictional)", "Programme controls (demo)"],
      suggestedAction: {
        label: "Log this draft review note to the audit trail",
        subject: "assistant",
        evidence: "AI drafted a review note for human edit; no applicant decision taken by AI.",
      },
      provider: "mock",
    };
  }
  if (p.includes("limit") || p.includes("control") || p.includes("category") || p.includes("declin")) {
    return {
      answer:
        "Controls check: a virtual card transaction succeeds only when the card is active, the merchant category is allowed, the amount is within the spend limit, and the balance covers it. Cash-like/crypto categories are excluded by default in the demo controls. Raising a limit or enabling a new category is a controls change — it should be audit-logged with the business reason.",
      classification: "Card controls",
      citations: ["Programme controls (demo)", "Internal policy: Card Controls v1 (fictional)"],
      suggestedAction: {
        label: "Log this controls review to the audit trail",
        subject: "programme-controls",
        evidence: "AI explained spend-limit/category decline logic; no controls changed by AI.",
      },
      provider: "mock",
    };
  }
  return {
    answer:
      "I can explain a screening flag, draft a KYC review note, or walk through card controls and declines. In demo mode this is a deterministic mock reply — wire a real provider in lib/ai.ts for live answers. I cannot approve applicants or issue virtual cards; those decisions stay with a named human and are audit-logged.",
    classification: "General",
    citations: ["Demo knowledge base (fictional)"],
    suggestedAction: {
      label: "Log this review to the audit trail",
      subject: "assistant",
      evidence: `AI review requested: "${prompt.slice(0, 120)}"`,
    },
    provider: "mock",
  };
}

export async function askAssistant(prompt: string): Promise<AssistantReply> {
  const p = provider();
  if (p === "mock" || !process.env.AI_API_KEY) return mockReply(prompt);
  // TODO: call the configured provider and map structured JSON to
  // AssistantReply. Keep the human-approval contract.
  return { ...mockReply(prompt), provider: `${p} (not wired yet — mock fallback)` };
}

/** Bounded, cited answer for the public agent surface (/api/agent/query). */
export async function answerAgentQuery(question: string) {
  const reply = await askAssistant(question);
  return {
    answer: reply.answer,
    classification: reply.classification,
    citations: reply.citations,
    confidence: "medium" as const,
    bounds: "Demo knowledge only. Not legal or regulatory advice. No applicant or card data is exposed by this endpoint.",
    humanEscalation: {
      required: true,
      reason: "Applicant approval and virtual card issuance require a named human approver.",
      route: "Escalate to the compliance lead via the CardGate dashboard audit log.",
    },
    provider: reply.provider,
  };
}
