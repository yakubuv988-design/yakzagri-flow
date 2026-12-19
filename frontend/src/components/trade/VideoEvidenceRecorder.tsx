'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import { t } from '@/lib/i18n';

const VideoRecorderCore = dynamic(
  () => import('./VideoRecorderCore').then((mod) => mod.VideoRecorderCore),
  {
    ssr: false,
    loading: () => (
      <div
        className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border-default bg-surface-1 p-8"
        role="status"
        aria-live="polite"
      >
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-border-default border-t-gold" />
        <p className="text-sm text-text-secondary">
          {t('trade.videoEvidence.loading')}
        </p>
      </div>
    ),
  }
);

interface VideoEvidenceRecorderProps {
  onRecorded?: (blob: Blob) => void;
  maxDurationSeconds?: number;
}

export function VideoEvidenceRecorder({
  onRecorded,
  maxDurationSeconds = 60,
}: VideoEvidenceRecorderProps) {
  const [isActive, setIsActive] = useState(false);

  if (!isActive) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-lg border border-border-subtle p-6">
        <p className="text-sm text-text-secondary">
          {t('trade.videoEvidence.prompt')}
        </p>
        <button
          type="button"
          onClick={() => setIsActive(true)}
          className="rounded-md bg-gold px-4 py-2 text-sm font-medium text-white hover:bg-gold/90"
        >
          {t('trade.videoEvidence.startRecording')}
        </button>
      </div>
    );
  }

  return (
    <VideoRecorderCore
      onRecorded={onRecorded}
      maxDurationSeconds={maxDurationSeconds}
    />
  );
}
