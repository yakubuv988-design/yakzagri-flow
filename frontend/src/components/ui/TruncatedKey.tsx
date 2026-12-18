"use client";

import { useState } from "react";

export function truncateKey(key: string, prefix = 4, suffix = 4): string {
  if (key.length <= prefix + suffix + 3) return key;
  return `${key.slice(0, prefix)}...${key.slice(-suffix)}`;
}

/** Truncated Stellar public key (GABC...WXYZ) with copy button and full-address tooltip. */
export function TruncatedKey({ value, className = "" }: { value: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);

  const copy = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setCopyError(false);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
      } else {
        const textarea = document.createElement("textarea");
        textarea.value = value;
        textarea.setAttribute("readonly", "");
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        document.body.appendChild(textarea);
        textarea.select();
        const ok = document.execCommand("copy");
        document.body.removeChild(textarea);
        if (!ok) throw new Error("copy failed");
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
      setCopyError(true);
      setTimeout(() => setCopyError(false), 2000);
    }
  };

  return (
    <span className={`stellar-address inline-flex items-center gap-1 font-mono ${className}`}>
      <span title={value} aria-label={value} tabIndex={0}>
        {truncateKey(value)}
      </span>
      <button
        type="button"
        onClick={copy}
        aria-label={copied ? "Copied public key" : "Copy public key"}
        title="Copy full public key"
        className="rounded p-0.5 text-text-muted hover:text-text-primary"
      >
        {copied ? "✓" : "⧉"}
      </button>
      <span role="status" aria-live="polite" className="sr-only">
        {copied ? "Copied to clipboard" : copyError ? "Failed to copy to clipboard" : ""}
      </span>
    </span>
  );
}
