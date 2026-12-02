'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { interviewChatApi } from '../services/interviewChat.service';

const HEARTBEAT_MS = 60_000;
/** Same grace period as the backend session reaper (CANDIDATE_LEFT_GRACE_MINUTES); the server's value wins. */
export const CANDIDATE_LEFT_GRACE_MINUTES = 10;

/**
 * Tells Core whether the candidate still has the chat room open, like the
 * voice agent does for voice rooms: a heartbeat every minute, "left" when the
 * page closes. A candidate away longer than the grace period has their
 * interview closed as CANDIDATE_LEFT (backend session reaper) and graded.
 *
 * Returns `awaySince` when the candidate comes back to a room they had left,
 * so the page can say so, `pausedSeconds` (the clock stood still while they
 * were away, so the runtime's `startedAt` moved and must be reloaded), and
 * `graceMinutes` for the warnings.
 */
export function useChatPresence(sessionId: string, open: boolean) {
  const [awaySince, setAwaySince] = useState<string | null>(null);
  const [pausedSeconds, setPausedSeconds] = useState(0);
  const [graceMinutes, setGraceMinutes] = useState(CANDIDATE_LEFT_GRACE_MINUTES);
  const openRef = useRef(open);
  useEffect(() => {
    openRef.current = open;
  });

  const beat = useCallback(async () => {
    if (!openRef.current) return;
    try {
      const result = await interviewChatApi.presence(sessionId);
      setGraceMinutes(result.graceMinutes || CANDIDATE_LEFT_GRACE_MINUTES);
      if (result.awaySince) setAwaySince(result.awaySince);
      if (result.pausedSeconds) setPausedSeconds((total) => total + (result.pausedSeconds ?? 0));
    } catch {
      // A missed heartbeat is fine: the next one (or the page's own requests) follows.
    }
  }, [sessionId]);

  useEffect(() => {
    if (!open) return;
    const first = window.setTimeout(() => void beat(), 0);
    const timer = window.setInterval(() => void beat(), HEARTBEAT_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void beat();
    };
    const onPageHide = () => interviewChatApi.presenceLeft(sessionId);
    // The browser's own "leave site?" prompt is the only thing allowed while a tab closes.
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [open, sessionId, beat]);

  return { awaySince, pausedSeconds, graceMinutes, dismissAway: () => setAwaySince(null) };
}
