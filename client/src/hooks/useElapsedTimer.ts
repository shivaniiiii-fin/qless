import { useEffect, useState } from 'react';

function formatElapsed(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

/**
 * Displays an elapsed consultation timer. Never auto-completes a consultation.
 */
export function useElapsedTimer(startedAt: string | null): string | null {
  const [elapsedText, setElapsedText] = useState<string | null>(() => {
    if (!startedAt) {
      return null;
    }
    return formatElapsed(Date.now() - Date.parse(startedAt));
  });

  useEffect(() => {
    if (!startedAt) {
      setElapsedText(null);
      return;
    }

    const startMs = Date.parse(startedAt);
    const update = () => setElapsedText(formatElapsed(Date.now() - startMs));
    update();

    const intervalId = window.setInterval(update, 1000);
    return () => window.clearInterval(intervalId);
  }, [startedAt]);

  return elapsedText;
}
