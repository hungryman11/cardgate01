/**
 * site.config.ts — CardGate rebrand of Isaac's hackathon shell.
 * Cloned from ~/workspace/hackathon-shell for the Vibed Hackathon
 * (Cards track). All demo data is fictional; sandbox/mock mode only.
 */
export const site = {
  name: "CardGate by GAITECH",
  logoText: "C",
  tagline: "Compliance before issuance. Verified virtual cards.",
  description:
    "CardGate is a compliance-first control layer for virtual cards for African freelancers and remote teams. KYC/AML checks, sanctions screening, spend controls and an audit trail come before any virtual card is issued — never after.",
  accent: "#38bdf8",
  demoBanner:
    "Demo mode — fictional applicants and mock Cards API. No real cards, funds, wallets or tokens. Changes reset with the demo data.",
  nav: [
    { label: "Overview", href: "/dashboard" },
    { label: "Applicants", href: "/dashboard/applicants" },
    { label: "Virtual Cards", href: "/dashboard/cards" },
    { label: "Controls", href: "/dashboard/controls" },
    { label: "AI Assistant", href: "/dashboard/assistant" },
    { label: "Audit Log", href: "/dashboard/audit" },
    { label: "Webhook Inbox", href: "/dashboard/webhooks" },
  ],
  landing: {
    problemTitle: "Teams need virtual cards. Finance and compliance need control first.",
    problemBody:
      "Freelancers and remote teams across Africa need virtual cards to pay for tools, ads and services. But issuing cards without verified identity, screening and spend controls creates fraud, sanctions and audit risk. CardGate puts the compliance gate in front of issuance, so every virtual card has a verified holder, defined limits and evidence a finance or compliance lead can review.",
    steps: [
      { title: "Verify", body: "KYC checklist, document review and sanctions/PEP screening for every applicant. No verification, no virtual card." },
      { title: "Set controls", body: "Spend limits, allowed merchant categories and approval thresholds are set before issuance, not after misuse." },
      { title: "Issue virtual card", body: "Only approved applicants can receive a virtual card through the Cards API. Issuance to anyone else is blocked and logged." },
      { title: "Audit", body: "Top-ups, transactions, declines and decisions land in one audit trail: who, what, when and the evidence." },
    ],
    features: [
      { title: "Compliance gate", body: "Virtual card issuance is hard-blocked until KYC is approved. Try it in the demo — the block is the product." },
      { title: "KYC workflow", body: "Pending, documents, screening, approved or rejected — with a checklist and human decision at every step." },
      { title: "Sanctions & PEP screening", body: "Screening results with match rationale, explained by AI, decided by a named human reviewer." },
      { title: "Spend controls", body: "Per-virtual-card limits and merchant-category controls, with a programme-wide default policy." },
      { title: "Webhook-driven audit", body: "Card issued, top-up, transaction and declined events update balances and the audit log automatically." },
      { title: "Human-approved AI", body: "AI explains flags and drafts review notes. It never approves an applicant or issues a virtual card itself." },
    ],
  },
} as const;
