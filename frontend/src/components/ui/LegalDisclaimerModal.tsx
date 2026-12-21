"use client";

import { useEffect, useState } from "react";
import { ShieldAlert, CheckCircle2 } from "lucide-react";
import {
  hasAcceptedLegalDisclaimer,
  persistLegalDisclaimerAcceptance,
} from "@/lib/legalDisclaimer";

const POLICY_VERSION = "1.0";

interface LegalDisclaimerModalProps {
  open: boolean;
  onAccept: () => void;
}

export function LegalDisclaimerModal({
  open,
  onAccept,
}: LegalDisclaimerModalProps) {
  const [acknowledged, setAcknowledged] = useState(false);

  useEffect(() => {
    if (!open) {
      setAcknowledged(false);
    }
  }, [open]);

  if (!open) return null;

  const handleAccept = () => {
    if (!acknowledged) return;
    persistLegalDisclaimerAcceptance(POLICY_VERSION);
    onAccept();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="legal-disclaimer-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
    >
      <div className="w-full max-w-lg rounded-xl border border-white/10 bg-surface-2 p-6 shadow-elev-3">
        <div className="mb-4 flex items-center gap-2">
          <ShieldAlert className="h-5 w-5 text-status-warning" aria-hidden="true" />
          <h2
            id="legal-disclaimer-title"
            className="text-lg font-semibold text-text-primary"
          >
            Legal Disclaimer
          </h2>
        </div>

        <div className="max-h-64 overflow-y-auto pr-2 text-sm text-text-secondary">
          <p className="mb-3">
            By using this application you acknowledge that participation in
            loss-sharing escrow arrangements carries financial risk. You are
            solely responsible for reviewing the terms and understanding the
            loss-sharing ratio before proceeding.
          </p>
          <p>
            This software is provided &ldquo;as is&rdquo; without warranties of
            any kind. Always consult independent legal and financial advice
            before entering into binding agreements.
          </p>
        </div>

        <label className="mt-4 flex cursor-pointer items-start gap-2 text-sm text-text-secondary">
          <input
            type="checkbox"
            checked={acknowledged}
            onChange={(e) => setAcknowledged(e.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 rounded border-border-default accent-status-info focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus"
          />
          <span>
            I understand and agree to the loss-sharing ratio and escrow terms
            (v{POLICY_VERSION})
          </span>
        </label>

        <div className="mt-6 flex justify-end gap-2">
          <button
            type="button"
            disabled={!acknowledged}
            onClick={handleAccept}
            className="inline-flex items-center gap-2 rounded-lg bg-status-info px-4 py-2 text-sm font-medium text-text-inverse transition-colors hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus disabled:cursor-not-allowed disabled:opacity-50"
          >
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            Accept
          </button>
        </div>
      </div>
    </div>
  );
}

export function useLegalDisclaimerAccepted(): boolean {
  const [accepted, setAccepted] = useState(false);

  useEffect(() => {
    setAccepted(hasAcceptedLegalDisclaimer(POLICY_VERSION));
  }, []);

  return accepted;
}
