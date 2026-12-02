'use client';

import { Camera, Eye, Info, Smile } from 'lucide-react';
import { useLanguage } from '@/i18n/LanguageProvider';
import { fmt } from '@/i18n/format';
import type { VisionAssessment } from './assessment';

function percent(value: number | null | undefined): number | null {
  return typeof value === 'number' ? Math.round(value * 100) : null;
}

function Component({
  icon,
  title,
  level,
  observation,
}: {
  icon: React.ReactNode;
  title: string;
  level: number | null;
  observation: string | null;
}) {
  const { t } = useLanguage();
  return (
    <div className="rounded-2xl border border-[#E8EDF7] bg-[#FAFBFD] p-4">
      <div className="flex items-center justify-between gap-3">
        <span className="flex items-center gap-2 text-sm font-semibold">
          {icon}
          {title}
        </span>
        <span className="text-xs font-semibold text-[#204195]">
          {level === null ? '—' : fmt(t('vision.report.levelOf'), { level })}
        </span>
      </div>
      <div className="mt-2 flex gap-1" aria-hidden="true">
        {[1, 2, 3, 4].map((step) => (
          <span key={step} className={`h-1.5 flex-1 rounded-full ${level !== null && step <= level ? 'bg-[#204195]' : 'bg-[#DCE4F3]'}`} />
        ))}
      </div>
      {observation ? <p className="mt-2 text-xs leading-5 text-[#475569]">{observation}</p> : null}
    </div>
  );
}

/**
 * Camera feedback beside the answer report. Shows the score and its two
 * components with what was observed; no level label ("confident", ...) until
 * the rubric has been checked against human raters (plan §2.4).
 */
export function VisionAssessmentCard({ assessment }: { assessment: VisionAssessment }) {
  const { t } = useLanguage();
  const scored = assessment.status === 'scored' && typeof assessment.score === 'number';
  const gazePct = percent(assessment.gaze?.toward_ratio);
  const gazeLevel = assessment.gaze?.level ?? null;
  const smileLevel = assessment.smile?.level ?? null;
  const validPct = percent(assessment.valid_frame_ratio);
  const tips = [
    gazeLevel !== null && gazeLevel <= 2 ? t('vision.report.tip.gaze') : null,
    smileLevel !== null && smileLevel <= 2 ? t('vision.report.tip.smile') : null,
    assessment.reason === 'low_quality' ? t('vision.report.tip.quality') : null,
  ].filter((tip): tip is string => Boolean(tip));

  return (
    <section className="rounded-2xl border border-[#DCE4F3] bg-white p-5 shadow-[0_16px_40px_-32px_rgba(20,36,75,0.2)] sm:p-6 print:shadow-none print:break-inside-avoid">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-2xl bg-[#EEF2FD] text-[#204195]">
            <Camera className="size-5" aria-hidden="true" />
          </span>
          <div>
            <h3 className="font-display text-base font-bold text-[#14244B]">{t('vision.report.title')}</h3>
            <p className="text-xs text-[#607096]">{t('vision.report.subtitle')}</p>
          </div>
        </div>
        <div className="text-right">
          {scored ? (
            <>
              <p className="font-display text-3xl font-bold text-[#14244B]">
                {Math.round(assessment.score as number)}
                <span className="text-base font-semibold text-[#607096]">/100</span>
              </p>
              <p className="text-xs text-[#607096]">{t('vision.report.score')}</p>
            </>
          ) : (
            <p className="max-w-[14rem] text-sm font-semibold text-[#8A5A00]">{t('vision.report.insufficient')}</p>
          )}
        </div>
      </div>

      {!scored && assessment.reason ? (
        <p className="mt-3 text-sm text-[#475569]">{t(`vision.report.reason.${assessment.reason}`)}</p>
      ) : null}

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Component
          icon={<Eye className="size-4 text-[#204195]" aria-hidden="true" />}
          title={t('vision.report.gaze')}
          level={gazeLevel}
          observation={gazePct === null ? null : fmt(t('vision.report.gazeObservation'), { pct: gazePct })}
        />
        <Component
          icon={<Smile className="size-4 text-[#204195]" aria-hidden="true" />}
          title={t('vision.report.smile')}
          level={smileLevel}
          observation={
            assessment.smile && assessment.smile.valid_windows > 0
              ? fmt(t('vision.report.smileObservation'), {
                  clear: assessment.smile.clear_windows,
                  valid: assessment.smile.valid_windows,
                })
              : null
          }
        />
      </div>

      {validPct !== null ? (
        <p className="mt-3 text-xs text-[#607096]">{fmt(t('vision.report.coverage'), { pct: validPct })}</p>
      ) : null}

      {tips.length ? (
        <ul className="mt-3 space-y-1.5 text-sm text-[#14244B]">
          {tips.map((tip) => (
            <li key={tip}>{tip}</li>
          ))}
        </ul>
      ) : null}

      <p className="mt-4 flex items-start gap-2 rounded-2xl bg-[#F5F8FF] px-3 py-2.5 text-xs leading-5 text-[#475569]">
        <Info className="mt-0.5 size-4 shrink-0 text-[#204195]" aria-hidden="true" />
        <span>{t('vision.report.disclaimer')}</span>
      </p>
    </section>
  );
}
