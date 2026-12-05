'use client';

import { AlertCircle, Camera, CheckCircle2, Loader2, RotateCcw, ShieldCheck } from 'lucide-react';
import { useLanguage } from '@/i18n/LanguageProvider';
import { useVisionPreflight, type VisionSetup } from './useVisionPreflight';

/**
 * Required before a video interview when camera feedback is on: camera
 * permission, a face held steady for 3 s, then the candidate confirms.
 */
export function VisionPreflightCard({ onReady }: { onReady: (setup: VisionSetup) => void }) {
  const { t } = useLanguage();
  const { videoRef, phase, error, progress, faceVisible, inferenceUnavailable, start, confirm } = useVisionPreflight();
  const busy = phase === 'requesting' || phase === 'loading';
  const showVideo = phase !== 'idle' && phase !== 'error';

  const statusLine =
    phase === 'requesting'
      ? t('vision.preflight.requesting')
      : phase === 'loading'
        ? t('vision.preflight.loading')
        : phase === 'searching'
          ? faceVisible || progress > 0
            ? t('vision.preflight.searching')
            : t('vision.preflight.faceLost')
          : phase === 'ready'
            ? inferenceUnavailable
              ? t('vision.preflight.inferenceUnavailable')
              : t('vision.preflight.ready')
            : null;

  return (
    <div className="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto bg-[#14244B]/80 p-4 sm:items-center lg:absolute lg:z-10">
      <section className="my-auto w-full max-w-md rounded-3xl bg-white p-6 text-[#14244B] shadow-[0_28px_60px_-30px_rgba(0,0,0,0.7)]">
        <div className="flex items-center gap-3.5 border-b border-[#EAEFF8] pb-4">
          <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-[#EEF2FD] text-[#204195]">
            <Camera className="size-6" aria-hidden="true" />
          </span>
          <div>
            <h2 className="font-display text-lg font-bold">{t('vision.preflight.title')}</h2>
            <p className="text-xs text-[#607096]">{t('vision.preflight.subtitle')}</p>
          </div>
        </div>

        <div className="relative mt-4 aspect-[4/3] overflow-hidden rounded-2xl bg-[#E8EDF5]">
          {/* Mounted from the start: the preflight attaches its camera stream here. */}
          <video
            ref={videoRef}
            autoPlay
            muted
            playsInline
            className={`absolute inset-0 h-full w-full -scale-x-100 object-cover ${showVideo ? '' : 'invisible'}`}
          />
          {!showVideo ? (
            <div className="absolute inset-0 grid place-items-center text-[#607096]">
              <Camera className="size-8" aria-hidden="true" />
            </div>
          ) : null}
          {phase === 'searching' || phase === 'ready' ? (
            <div className="absolute inset-x-3 bottom-3 h-1.5 overflow-hidden rounded-full bg-white/70">
              <div
                className="h-full rounded-full bg-[#287A4B] transition-[width] duration-300"
                style={{ width: `${Math.round((phase === 'ready' ? 1 : progress) * 100)}%` }}
              />
            </div>
          ) : null}
        </div>

        {statusLine ? (
          <p role="status" aria-live="polite" className="mt-3 flex items-start gap-2 text-sm">
            {busy ? (
              <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin text-[#204195]" aria-hidden="true" />
            ) : phase === 'ready' && !inferenceUnavailable ? (
              <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-[#287A4B]" aria-hidden="true" />
            ) : (
              <AlertCircle className="mt-0.5 size-4 shrink-0 text-[#8A5A00]" aria-hidden="true" />
            )}
            <span>{statusLine}</span>
          </p>
        ) : null}

        {phase === 'error' && error ? (
          <p role="alert" className="mt-4 flex items-start gap-2 rounded-2xl bg-[#FDF2F2] px-3 py-2.5 text-xs text-[#C43B3B]">
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>{t(`vision.preflight.error.${error}`)}</span>
          </p>
        ) : null}

        <ol className="mt-4 space-y-2 text-sm">
          {[t('vision.preflight.step.position'), t('vision.preflight.step.light'), t('vision.preflight.step.look')].map(
            (step, index) => (
              <li key={step} className="flex items-start gap-2.5">
                <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-[#F0F4FC] text-[11px] font-bold text-[#204195]">
                  {index + 1}
                </span>
                <span className="leading-snug">{step}</span>
              </li>
            ),
          )}
        </ol>

        <p className="mt-4 flex items-start gap-2 rounded-2xl bg-[#F5F8FF] px-3 py-2.5 text-xs leading-5 text-[#475569]">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-[#204195]" aria-hidden="true" />
          <span>{t('vision.preflight.notice')}</span>
        </p>

        {phase === 'ready' ? (
          <button
            type="button"
            onClick={() => onReady(confirm())}
            className="mt-5 inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[#204195] px-6 text-sm font-semibold text-white transition hover:bg-[#183275]"
          >
            <CheckCircle2 className="size-4" aria-hidden="true" />
            {t('vision.preflight.confirm')}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void start()}
            disabled={busy || phase === 'searching'}
            className="mt-5 inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[#204195] px-6 text-sm font-semibold text-white transition hover:bg-[#183275] disabled:opacity-70"
          >
            {busy || phase === 'searching' ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : phase === 'error' ? (
              <RotateCcw className="size-4" aria-hidden="true" />
            ) : (
              <Camera className="size-4" aria-hidden="true" />
            )}
            {phase === 'error' ? t('vision.preflight.retry') : t('vision.preflight.enable')}
          </button>
        )}
      </section>
    </div>
  );
}
