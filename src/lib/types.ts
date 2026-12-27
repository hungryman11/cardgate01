/** CardGate domain types. All demo records are fictional. */

export type RiskLevel = "low" | "medium" | "high";

/** KYC workflow: pending -> documents -> screening -> approved | rejected */
export type KycStatus = "pending" | "documents" | "screening" | "approved" | "rejected";

export interface KycChecklist {
  governmentId: boolean;
  proofOfAddress: boolean;
  selfieLiveness: boolean;
  sourceOfFunds: boolean;
}

export interface ScreeningResult {
  status: "not_run" | "clear" | "flagged";
  sanctionsMatchScore: number | null; // 0-100, mock
  pep: boolean;
  summary: string;
  screenedAt: string | null;
}

export interface Applicant {
  id: string;
  name: string; // fictional demo names only
  email: string; // fictional
  country: string;
  applicantType: "freelancer" | "remote_team_member" | "team_admin";
  team: string; // fictional team/company
  kycStatus: KycStatus;
  risk: RiskLevel;
  checklist: KycChecklist;
  screening: ScreeningResult;
  decisionNote: string;
  createdAt: string;
  updatedAt: string;
}

export type CardStatus = "active" | "frozen" | "closed";

export interface VirtualCard {
  id: string;
  applicantId: string;
  holderName: string;
  last4: string; // mock only, never a real PAN
  status: CardStatus;
  currency: "USD";
  balanceUsd: number;
  spendLimitUsd: number;
  allowedCategories: string[];
  providerCardId: string; // mock/sandbox adapter id
  issuedAt: string;
  updatedAt: string;
}

export interface CardTransaction {
  id: string;
  cardId: string;
  at: string;
  type: "topup" | "purchase" | "declined";
  merchant: string;
  category: string;
  amountUsd: number;
  status: "succeeded" | "declined";
  note: string;
}

export interface ProgrammeControls {
  defaultSpendLimitUsd: number;
  allowedCategories: string[];
  approvalThresholdUsd: number; // top-ups/decisions above this need named approver note
  requireScreeningClear: boolean;
  blockHighRisk: boolean;
}

export interface AuditEntry {
  id: string;
  at: string;
  actor: string;
  action: string;
  subject: string;
  evidence: string;
}

export interface WebhookEvent {
  id: string;
  at: string;
  source: string;
  type: string;
  payload: Record<string, unknown>;
}

export const MERCHANT_CATEGORIES = [
  "Software & SaaS",
  "Advertising",
  "Travel",
  "Office & Equipment",
  "Education",
  "Groceries",
  "Entertainment",
  "Cash-like / Crypto",
] as const;
