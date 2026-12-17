import type { AuditAction, AuditTargetType, LedgerTransactionRecord, PayoutRecord, RefundRecord } from "@/types/domain";
import { humanizeCode } from "./config";

/** Plain words for audit actions. The raw code is kept for filters and exports only. */
export const AUDIT_ACTION_LABEL: Record<AuditAction, string> = {
  QUOTE_SET: "Quote set",
  PAYMENT_CAPTURED: "Payment received",
  REFUND_EXECUTED: "Refund paid",
  PAYOUT_EXECUTED: "Payout sent",
  RESERVE_HELD: "Reserve held",
  RESERVE_RELEASED: "Reserve released",
  ROLE_APPOINTED: "Staff appointed",
  ROLE_REVOKED: "Staff access removed",
  USER_SUSPENDED: "Account suspended",
  USER_REMOVED: "Account removed",
  USER_REINSTATED: "Account reinstated",
  BLACKLIST_ADDED: "Added to blacklist",
  BLACKLIST_REMOVED: "Removed from blacklist",
  MESSAGE_MODERATED: "Message moderated",
  CONFIG_CHANGED: "Setting changed",
  PNL_MANUAL_COST_UPDATED: "Monthly costs updated",
  PII_VIEWED: "Private details viewed",
  EXPORT_CREATED: "File exported",
  EXPORT_PII: "File with PAN exported",
  CREDITS_REDEEMED: "Credits used",
  CHARGEBACK_RECORDED: "Chargeback recorded",
};

export function auditActionLabel(action: string): string {
  return (AUDIT_ACTION_LABEL as Record<string, string>)[action] ?? humanizeCode(action);
}

export const AUDIT_TARGET_LABEL: Record<AuditTargetType, string> = {
  project: "Project",
  user: "Person",
  config: "Setting",
  blacklist: "Blacklist",
  pnl: "P&L",
  export: "Export",
  message: "Message",
};

export const TX_TYPE_LABEL: Record<LedgerTransactionRecord["type"], string> = {
  CLIENT_PAYMENT: "Client payment",
  GATEWAY_FEE: "Payment fee",
  CREDIT_REDEMPTION: "Credits used",
  REFUND: "Refund",
  CHARGEBACK: "Chargeback",
  CHARGEBACK_FEE: "Chargeback fee",
  DOER_PAYOUT: "Doer payout",
  SUPERVISOR_SHARE: "Supervisor share",
  TDS_WITHHELD: "TDS withheld",
  RESERVE_HOLD: "Reserve held",
  RESERVE_RELEASE: "Reserve released",
  REFERRAL_BONUS: "Referral bonus",
};

export function txTypeLabel(type: string): string {
  return (TX_TYPE_LABEL as Record<string, string>)[type] ?? humanizeCode(type);
}

export const PAYOUT_KIND_LABEL: Record<PayoutRecord["kind"], string> = {
  PROJECT: "Project payout",
  REFERRAL_BONUS: "Referral bonus",
  BALANCE_SETTLEMENT: "Balance settlement",
  SUPERVISOR_SHARE: "Supervisor share",
};

export const PAYOUT_STATUS_LABEL: Record<PayoutRecord["status"], string> = {
  awaiting_execution: "Waiting to send",
  processing: "Sending",
  processed: "Sent",
  failed: "Failed",
  withheld: "Withheld",
};

export const REFUND_STATUS_LABEL: Record<RefundRecord["status"], string> = {
  recommended: "Recommended",
  processing: "Sending",
  processed: "Refunded",
  rejected: "Rejected",
  failed: "Failed",
};
