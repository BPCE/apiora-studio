/** Formats a measured wait/run duration for the linter panel meta line. */
export function formatLintDurationMs(durationMs: number): string {
  if (!Number.isFinite(durationMs) || durationMs < 0) {
    return '';
  }

  if (durationMs < 10_000) {
    const rounded = Math.round(durationMs / 100) / 10;
    return `${rounded}s`;
  }

  const totalSeconds = Math.round(durationMs / 1000);

  if (totalSeconds < 60) {
    return `${totalSeconds}s`;
  }

  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;

  return seconds === 0 ? `${minutes} min` : `${minutes} min ${seconds}s`;
}

/** Minute-granularity relative label (no per-second churn). */
export function formatLintRelativeAgo(lintedAt: string, nowMs: number): string {
  const then = Date.parse(lintedAt);

  if (Number.isNaN(then)) {
    return '';
  }

  const deltaMs = Math.max(0, nowMs - then);
  const minutes = Math.floor(deltaMs / 60_000);

  if (minutes < 1) {
    return 'just now';
  }

  if (minutes === 1) {
    return '1 minute ago';
  }

  if (minutes < 60) {
    return `${minutes} minutes ago`;
  }

  const hours = Math.floor(minutes / 60);

  if (hours === 1) {
    return '1 hour ago';
  }

  if (hours < 24) {
    return `${hours} hours ago`;
  }

  return new Intl.DateTimeFormat('en', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date(then));
}

export function formatLintAbsoluteAt(lintedAt: string): string {
  const then = Date.parse(lintedAt);

  if (Number.isNaN(then)) {
    return '';
  }

  return new Intl.DateTimeFormat('en', {
    dateStyle: 'short',
    timeStyle: 'medium',
  }).format(new Date(then));
}

/** e.g. `Linted 1 minute ago · took 4.2s` */
export function formatLintRunMeta(options: {
  lintedAt: string | null | undefined;
  durationMs: number | null | undefined;
  nowMs: number;
}): string {
  const parts: string[] = [];

  if (options.lintedAt) {
    const ago = formatLintRelativeAgo(options.lintedAt, options.nowMs);

    if (ago) {
      parts.push(`Linted ${ago}`);
    }
  }

  if (options.durationMs != null) {
    const duration = formatLintDurationMs(options.durationMs);

    if (duration) {
      parts.push(`took ${duration}`);
    }
  }

  return parts.join(' · ');
}

export function formatLintRunMetaTitle(options: {
  lintedAt: string | null | undefined;
  durationMs: number | null | undefined;
}): string {
  const parts: string[] = [];

  if (options.lintedAt) {
    const absolute = formatLintAbsoluteAt(options.lintedAt);

    if (absolute) {
      parts.push(`Completed ${absolute}`);
    }
  }

  if (options.durationMs != null) {
    const duration = formatLintDurationMs(options.durationMs);

    if (duration) {
      parts.push(`runtime ${duration}`);
    }
  }

  return parts.join(' · ');
}
