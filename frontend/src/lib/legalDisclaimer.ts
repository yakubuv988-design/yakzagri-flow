const STORAGE_KEY = "amana.legalDisclaimer";

interface LegalDisclaimerAcceptance {
  acceptedAt: string;
  policyVersion: string;
}

export function persistLegalDisclaimerAcceptance(policyVersion: string): void {
  if (typeof window === "undefined") return;
  const payload: LegalDisclaimerAcceptance = {
    acceptedAt: new Date().toISOString(),
    policyVersion,
  };
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage failures (private mode, quota, etc.)
  }
}

export function hasAcceptedLegalDisclaimer(policyVersion: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return false;
    if (raw === "accepted") return true;
    const parsed = JSON.parse(raw) as Partial<LegalDisclaimerAcceptance>;
    return parsed?.policyVersion === policyVersion;
  } catch {
    return false;
  }
}
