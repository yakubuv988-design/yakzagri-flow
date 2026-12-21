import type { TransactionEvent } from "@/types/trade";

export type EventSeverityTone = "info" | "success" | "warning" | "danger" | "neutral";

export interface EventPresentation {
  topic: string;
  name: string;
  title: string;
  icon: string;
  tone: EventSeverityTone;
  formatDetail: (event: TransactionEvent) => string;
}

const defaultDetail = (event: TransactionEvent): string => event.description ?? "";

const EVENT_PRESENTATIONS: Record<string, EventPresentation> = {
  TRDCRT: {
    topic: "TRDCRT",
    name: "TradeCreated",
    title: "Trade created",
    icon: "plus-circle",
    tone: "info",
    formatDetail: defaultDetail,
  },
  TRDFND: {
    topic: "TRDFND",
    name: "TradeFunded",
    title: "Trade funded",
    icon: "wallet",
    tone: "info",
    formatDetail: defaultDetail,
  },
  MNFST: {
    topic: "MNFST",
    name: "ManifestSubmitted",
    title: "Manifest submitted",
    icon: "file-text",
    tone: "info",
    formatDetail: defaultDetail,
  },
  VIDPRF: {
    topic: "VIDPRF",
    name: "VideoProofSubmitted",
    title: "Video proof submitted",
    icon: "video",
    tone: "info",
    formatDetail: defaultDetail,
  },
  DELCNF: {
    topic: "DELCNF",
    name: "DeliveryConfirmed",
    title: "Delivery confirmed",
    icon: "package-check",
    tone: "success",
    formatDetail: defaultDetail,
  },
  DISINI: {
    topic: "DISINI",
    name: "DisputeInitiated",
    title: "Dispute initiated",
    icon: "alert-triangle",
    tone: "warning",
    formatDetail: defaultDetail,
  },
  DISRES: {
    topic: "DISRES",
    name: "DisputeResolved",
    title: "Dispute resolved",
    icon: "gavel",
    tone: "success",
    formatDetail: defaultDetail,
  },
  RELSD: {
    topic: "RELSD",
    name: "FundsReleased",
    title: "Funds released",
    icon: "unlock",
    tone: "success",
    formatDetail: defaultDetail,
  },
  CLWBCK: {
    topic: "CLWBCK",
    name: "ClawbackExecuted",
    title: "Clawback executed",
    icon: "rotate-ccw",
    tone: "danger",
    formatDetail: defaultDetail,
  },
  DEDEXT: {
    topic: "DEDEXT",
    name: "DeadlineExtended",
    title: "Deadline extended",
    icon: "clock",
    tone: "warning",
    formatDetail: defaultDetail,
  },
  PTHPAY: {
    topic: "PTHPAY",
    name: "PathPaymentExecuted",
    title: "Path payment executed",
    icon: "route",
    tone: "info",
    formatDetail: defaultDetail,
  },
  TRDCAN: {
    topic: "TRDCAN",
    name: "TradeCancelled",
    title: "Trade cancelled",
    icon: "x-circle",
    tone: "danger",
    formatDetail: defaultDetail,
  },
  TRDEXP: {
    topic: "TRDEXP",
    name: "TradeExpired",
    title: "Trade expired",
    icon: "clock-alert",
    tone: "warning",
    formatDetail: defaultDetail,
  },
  TRDREF: {
    topic: "TRDREF",
    name: "TradeRefunded",
    title: "Trade refunded",
    icon: "rotate-ccw",
    tone: "info",
    formatDetail: defaultDetail,
  },
  ESCROW: {
    topic: "ESCROW",
    name: "EscrowInitialized",
    title: "Escrow initialized",
    icon: "shield",
    tone: "info",
    formatDetail: defaultDetail,
  },
  DEPOSIT: {
    topic: "DEPOSIT",
    name: "DepositReceived",
    title: "Deposit received",
    icon: "arrow-down-circle",
    tone: "info",
    formatDetail: defaultDetail,
  },
  WITHDRAW: {
    topic: "WITHDRAW",
    name: "WithdrawalCompleted",
    title: "Withdrawal completed",
    icon: "arrow-up-circle",
    tone: "success",
    formatDetail: defaultDetail,
  },
  REFUND: {
    topic: "REFUND",
    name: "RefundIssued",
    title: "Refund issued",
    icon: "rotate-ccw",
    tone: "info",
    formatDetail: defaultDetail,
  },
  FEE: {
    topic: "FEE",
    name: "FeeCollected",
    title: "Fee collected",
    icon: "percent",
    tone: "neutral",
    formatDetail: defaultDetail,
  },
  PAUSE: {
    topic: "PAUSE",
    name: "ContractPaused",
    title: "Contract paused",
    icon: "pause-circle",
    tone: "warning",
    formatDetail: defaultDetail,
  },
  UNPAUSE: {
    topic: "UNPAUSE",
    name: "ContractResumed",
    title: "Contract resumed",
    icon: "play-circle",
    tone: "success",
    formatDetail: defaultDetail,
  },
  UPGRADE: {
    topic: "UPGRADE",
    name: "ContractUpgraded",
    title: "Contract upgraded",
    icon: "arrow-up",
    tone: "info",
    formatDetail: defaultDetail,
  },
  ADMIN: {
    topic: "ADMIN",
    name: "AdminChanged",
    title: "Admin changed",
    icon: "user-cog",
    tone: "warning",
    formatDetail: defaultDetail,
  },
  RATING: {
    topic: "RATING",
    name: "RatingSubmitted",
    title: "Rating submitted",
    icon: "star",
    tone: "info",
    formatDetail: defaultDetail,
  },
  NOTE: {
    topic: "NOTE",
    name: "NoteAdded",
    title: "Note added",
    icon: "message-square",
    tone: "neutral",
    formatDetail: defaultDetail,
  },
};

function formatFallbackTitle(topic: string): string {
  const normalized = topic.replace(/[_-]+/g, " ").trim();
  if (!normalized) return "Contract event";
  return normalized
    .toLowerCase()
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

export function getEventPresentation(topic: string): EventPresentation {
  const key = topic.trim().toUpperCase();
  const known = EVENT_PRESENTATIONS[key];
  if (known) return known;

  return {
    topic: key,
    name: key,
    title: formatFallbackTitle(topic),
    icon: "activity",
    tone: "neutral",
    formatDetail: defaultDetail,
  };
}

export function getEventPresentationForEvent(event: TransactionEvent): EventPresentation {
  const topic = event.eventType ?? event.title;
  return getEventPresentation(topic);
}

export const EVENT_PRESENTATION_TOPICS = Object.keys(EVENT_PRESENTATIONS);
