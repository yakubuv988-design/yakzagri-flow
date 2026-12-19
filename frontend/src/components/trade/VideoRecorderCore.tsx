'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { t } from '@/lib/i18n';

export interface VideoRecorderCoreProps {
  onRecorded?: (blob: Blob) => void;
  maxDurationSeconds?: number;
  className?: string;
}

type RecorderStatus = 'idle' | 'requesting' | 'recording' | 'stopped' | 'error';

export function VideoRecorderCore({
  onRecorded,
  maxDurationSeconds = 60,
  className,
}: VideoRecorderCoreProps) {
  const [status, setStatus] = useState<RecorderStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const [remaining, setRemaining] = useState<number>(maxDurationSeconds);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const countdownRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const previewUrlRef = useRef<string | null>(null);
  const onRecordedRef = useRef(onRecorded);
  onRecordedRef.current = onRecorded;

  const clearCountdown = useCallback(() => {
    if (countdownRef.current !== null) {
      clearInterval(countdownRef.current);
      countdownRef.current = null;
    }
  }, []);

  const stopStreamTracks = useCallback(() => {
    const stream = streamRef.current;
    if (stream) {
      stream.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // ignore track stop errors
        }
      });
      streamRef.current = null;
    }
  }, []);

  const revokePreviewUrl = useCallback(() => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
  }, []);

  const stopRecording = useCallback(() => {
    clearCountdown();
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        // ignore stop errors
      }
    }
  }, [clearCountdown]);

  const mapMediaError = useCallback((err: unknown): string => {
    const name = (err as { name?: string } | null)?.name;
    switch (name) {
      case 'NotAllowedError':
      case 'PermissionDeniedError':
        return t('videoRecorder.error.permissionDenied');
      case 'NotFoundError':
      case 'DevicesNotFoundError':
        return t('videoRecorder.error.notFound');
      case 'SecurityError':
        return t('videoRecorder.error.security');
      default:
        return t('videoRecorder.error.generic');
    }
  }, []);

  const startRecording = useCallback(async () => {
    setError(null);
    revokePreviewUrl();
    setPreviewUrl(null);
    setStatus('requesting');

    try {
      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        throw Object.assign(new Error('getUserMedia unavailable'), {
          name: 'NotFoundError',
        });
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: true,
      });
      streamRef.current = stream;

      const recorder = new MediaRecorder(stream);
      recorderRef.current = recorder;
      chunksRef.current = [];

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, {
          type: recorder.mimeType || 'video/webm',
        });
        chunksRef.current = [];

        revokePreviewUrl();
        const url = URL.createObjectURL(blob);
        previewUrlRef.current = url;
        setPreviewUrl(url);

        stopStreamTracks();
        setStatus('stopped');
        onRecordedRef.current?.(blob);
      };

      recorder.onerror = () => {
        clearCountdown();
        stopStreamTracks();
        setError(t('videoRecorder.error.generic'));
        setStatus('error');
      };

      recorder.start();
      setStatus('recording');
      setRemaining(maxDurationSeconds);

      clearCountdown();
      countdownRef.current = setInterval(() => {
        setRemaining((prev) => {
          const next = prev - 1;
          if (next <= 0) {
            clearCountdown();
            stopRecording();
            return 0;
          }
          return next;
        });
      }, 1000);
    } catch (err) {
      clearCountdown();
      stopStreamTracks();
      setError(mapMediaError(err));
      setStatus('error');
    }
  }, [
    clearCountdown,
    mapMediaError,
    maxDurationSeconds,
    revokePreviewUrl,
    stopRecording,
    stopStreamTracks,
  ]);

  useEffect(() => {
    return () => {
      clearCountdown();
      const recorder = recorderRef.current;
      if (recorder && recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          // ignore
        }
      }
      recorderRef.current = null;
      stopStreamTracks();
      revokePreviewUrl();
    };
  }, [clearCountdown, revokePreviewUrl, stopStreamTracks]);

  const isRecording = status === 'recording';
  const isBusy = status === 'requesting';

  return (
    <div
      className={`flex flex-col gap-3 rounded-lg border border-border-default bg-surface-1 p-4 ${
        className ?? ''
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium text-text-primary">
          {t('videoRecorder.title')}
        </span>
        {isRecording && (
          <span
            className="text-sm font-semibold text-gold"
            aria-live="polite"
            data-testid="video-recorder-countdown"
          >
            {t('videoRecorder.countdown', { seconds: remaining })}
          </span>
        )}
      </div>

      {error && (
        <p
          role="alert"
          className="rounded border border-border-default bg-surface-1 px-3 py-2 text-sm text-text-secondary"
          data-testid="video-recorder-error"
        >
          {error}
        </p>
      )}

      {previewUrl && (
        <video
          src={previewUrl}
          controls
          className="w-full rounded border border-border-default bg-surface-1"
          data-testid="video-recorder-preview"
        />
      )}

      <div className="flex items-center gap-2">
        {!isRecording ? (
          <button
            type="button"
            onClick={startRecording}
            disabled={isBusy}
            className="rounded bg-gold px-4 py-2 text-sm font-medium text-text-primary disabled:opacity-50"
            data-testid="video-recorder-start"
          >
            {isBusy ? t('videoRecorder.requesting') : t('videoRecorder.start')}
          </button>
        ) : (
          <button
            type="button"
            onClick={stopRecording}
            className="rounded border border-border-default bg-surface-1 px-4 py-2 text-sm font-medium text-text-secondary"
            data-testid="video-recorder-stop"
          >
            {t('videoRecorder.stop')}
          </button>
        )}
      </div>
    </div>
  );
}

export default VideoRecorderCore;