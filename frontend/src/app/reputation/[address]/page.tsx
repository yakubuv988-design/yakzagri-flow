"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import QRCode from "qrcode";
import { api, type ReputationResponse } from "@/lib/api";
import { summarizeReputation } from "@/lib/api/reputation";
import { t as translateCopy } from "@/lib/i18n";
import { ShareReputationButton } from "@/components/ShareReputationButton";

export default function UserReputationPage() {
  const params = useParams<{ address: string }>();
  const address = params.address;
  const [data, setData] = useState<ReputationResponse | null>(null);
  const [showInfo, setShowInfo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [origin, setOrigin] = useState("");
  const [copied, setCopied] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [verifiedAt, setVerifiedAt] = useState("");

  useEffect(() => {
    let cancelled = false;
    api.reputation.getUserReputation(address)
      .then((response) => {
        if (!cancelled) setData(response);
      })
      .catch(() => {
        if (!cancelled) setError("Reputation details could not be loaded.");
      });
    return () => {
      cancelled = true;
    };
  }, [address]);

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const profileUrl = origin ? `${origin}/reputation/${address}` : "";

  useEffect(() => {
    if (!profileUrl) return;
    let cancelled = false;
    QRCode.toDataURL(profileUrl, { margin: 1, width: 180 })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl("");
      });
    return () => {
      cancelled = true;
    };
  }, [profileUrl]);

  useEffect(() => {
    if (data) setVerifiedAt(new Date().toISOString());
  }, [data]);

  async function copyProfileUrl() {
    try {
      await navigator.clipboard.writeText(profileUrl);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  // Only the outcome text and timestamp are shown, never counterparty details (#406).
  const disputeResolutions = (data?.history ?? []).filter((item) => item.type === "dispute_resolved");
  const resolvedPercent =
    data && data.disputedTrades > 0
      ? Math.min(100, Math.round((disputeResolutions.length / data.disputedTrades) * 100))
      : 0;

  return (
    <section className="mx-auto max-w-5xl space-y-6 px-6 py-8">
      <style>{`
        @media print {
          nav, aside, header, .no-print { display: none !important; }
          .certificate-print { border: none !important; box-shadow: none !important; }
        }
      `}</style>
      <Link href="/reputation" className="no-print text-sm text-text-secondary hover:text-text-primary">
        {translateCopy("ui.back_to_reputation")}
      </Link>
      <div>
        <h1 className="text-xl font-semibold text-text-primary">{translateCopy("ui.trader_reputation")}</h1>
        <p className="mt-1 break-all font-mono text-sm text-text-secondary">{address}</p>
        {data && (
          <div className="relative mt-3 inline-block">
            <button
              type="button"
              data-testid="endorsement-pill"
              aria-expanded={showInfo}
              aria-controls="endorsement-info"
              aria-describedby="endorsement-info"
              onClick={() => setShowInfo((v) => !v)}
              onKeyDown={(e) => {
                if (e.key === "Escape") setShowInfo(false);
              }}
              className="rounded-full border border-border-default bg-bg-card px-3 py-1 text-xs font-medium text-text-primary"
            >
              {translateCopy("ui.endorsements_pill", { count: data.endorsementCount ?? 0 })}
            </button>
            <div
              id="endorsement-info"
              role="tooltip"
              hidden={!showInfo}
              className="absolute left-0 z-10 mt-2 w-64 rounded-lg border border-border-default bg-bg-card p-3 text-xs text-text-secondary shadow-lg"
            >
              <p className="font-semibold text-text-primary">{translateCopy("ui.endorsements_info_title")}</p>
              <p className="mt-1">{translateCopy("ui.endorsements_info_body")}</p>
            </div>
          </div>
        )}
      </div>
      {error ? (
        <p role="alert" className="rounded-lg border border-status-danger/40 px-4 py-3 text-sm text-status-danger">
          {error}
        </p>
      ) : data ? (
        <>
          <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {[
              [translateCopy("ui.trust_score_2c7902e"), (() => { const s = summarizeReputation(data); return s.isNewParticipant ? s.scoreLabel : `${s.trustScore}%`; })()],
              [translateCopy("ui.rep_total_trades"), data.totalTrades],
              [translateCopy("ui.completed"), data.completedTrades],
              [translateCopy("ui.disputed"), data.disputedTrades],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg border border-border-default bg-bg-card p-4">
                <dt className="text-xs text-text-muted">{label}</dt>
                <dd className="mt-2 text-xl font-semibold text-text-primary">{value}</dd>
              </div>
            ))}
          </dl>
          {data.totalTrades === 0 ? (
            <p className="text-sm text-text-secondary">
              New participant: no trade history yet. Completed trades will build a trust score.
            </p>
          ) : null}
          <div className="certificate-print space-y-4 rounded-lg border border-border-default bg-bg-card p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="text-lg font-semibold text-text-primary">Trader Trust Certificate</h2>
                <p className="mt-1 text-xs text-text-muted">
                  Verified on-chain trade history summary
                </p>
              </div>
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`QR code linking to ${profileUrl}`}
                  data-testid="certificate-qr"
                  className="h-28 w-28 rounded border border-border-default bg-white p-1"
                />
              ) : null}
            </div>
            <div>
              <p className="text-xs text-text-muted">Stellar public key</p>
              <p className="stellar-address mt-1 break-all font-mono text-sm text-text-primary">{address}</p>
            </div>
            <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              {[
                [translateCopy("ui.trust_score_2c7902e"), `${data.trustScore}%`],
                [translateCopy("ui.rep_total_trades"), data.totalTrades],
                [translateCopy("ui.completed"), data.completedTrades],
                [translateCopy("ui.disputed"), data.disputedTrades],
              ].map(([label, value]) => (
                <div key={label} className="rounded-lg border border-border-default bg-bg-card p-4">
                  <dt className="text-xs text-text-muted">{label}</dt>
                  <dd className="mt-2 text-xl font-semibold text-text-primary">{value}</dd>
                </div>
              ))}
            </dl>
            {verifiedAt ? (
              <p className="text-xs text-text-muted">
                Verification timestamp: <span className="font-mono">{verifiedAt}</span>
              </p>
            ) : null}
          </div>
        </>
      ) : (
        <p role="status" className="text-sm text-text-secondary">{translateCopy("ui.reputation_loading")}</p>
      )}
      {data && data.endorsementCount != null ? (
        <details className="no-print inline-block text-sm">
          <summary
            className="cursor-pointer rounded-full border border-border-default bg-bg-card px-3 py-1 text-text-primary"
            aria-describedby="endorsement-help"
          >
            {data.endorsementCount} verified {data.endorsementCount === 1 ? "endorsement" : "endorsements"}
          </summary>
          <p id="endorsement-help" className="mt-2 max-w-sm rounded-lg border border-border-default bg-bg-card p-3 text-xs text-text-secondary">
            An endorsement comes from a verified counterparty who has settled at least 3 escrows with this farmer.
          </p>
        </details>
      ) : null}
      {profileUrl ? (
        <div className="no-print flex flex-wrap items-center gap-3 text-sm">
          <button
            type="button"
            onClick={copyProfileUrl}
            className="rounded-lg border border-border-default bg-bg-card px-3 py-2 text-text-primary"
          >
            {copied ? "Link copied" : "Copy profile link"}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="rounded-lg border border-border-default bg-bg-card px-3 py-2 text-text-primary"
          >
            Print / Download Certificate
          </button>
          <a
            href={`https://twitter.com/intent/tweet?url=${encodeURIComponent(profileUrl)}&text=${encodeURIComponent("My verified trader reputation")}`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-text-secondary hover:text-text-primary"
          >
            Share on Twitter
          </a>
          <a
            href={`https://wa.me/?text=${encodeURIComponent(profileUrl)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-text-secondary hover:text-text-primary"
          >
            Share on WhatsApp
          </a>
        </div>
      ) : null}
      {data && (
        <div className="space-y-4 rounded-lg border border-border-default bg-bg-card p-6">
          <div>
            <h2 className="text-lg font-semibold text-text-primary">Past Dispute Resolutions</h2>
            <p className="mt-1 text-sm text-text-secondary">
              {data.disputedTrades} disputed {data.disputedTrades === 1 ? "trade" : "trades"},{" "}
              {disputeResolutions.length} resolved ({resolvedPercent}%)
            </p>
          </div>
          {disputeResolutions.length === 0 ? (
            <p className="text-sm text-text-secondary">No resolved disputes yet.</p>
          ) : (
            <ol className="space-y-3">
              {disputeResolutions.map((item, index) => (
                <li key={`${item.timestamp}-${index}`} className="rounded-lg border border-border-default bg-bg-card p-3 text-sm">
                  <p className="text-text-primary">{item.outcome ?? "Dispute resolved"}</p>
                  <p className="mt-1 text-xs text-text-muted">{item.timestamp}</p>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </section>
  );
}
