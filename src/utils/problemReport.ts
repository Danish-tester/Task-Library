export const APP_VERSION = '1.0.0';
export const SUPPORT_EMAIL = 'jkjamalkh192@gmail.com';

function getShortDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Unknown device';
  const ua = navigator.userAgent || '';
  const os = /iphone/i.test(ua)
    ? 'iPhone'
    : /ipad/i.test(ua)
      ? 'iPad'
      : /android/i.test(ua)
        ? 'Android'
        : /windows/i.test(ua)
          ? 'Windows'
          : /macintosh|mac os x/i.test(ua)
            ? 'macOS'
            : /linux/i.test(ua)
              ? 'Linux'
              : 'Other OS';

  const browser = /edg\//i.test(ua)
    ? 'Edge'
    : /crios|chrome\//i.test(ua)
      ? 'Chrome'
      : /fxios|firefox\//i.test(ua)
        ? 'Firefox'
        : /safari\//i.test(ua) && !/chrome|crios/i.test(ua)
          ? 'Safari'
          : 'Browser';

  const screenPart =
    typeof window !== 'undefined' ? `${window.innerWidth}x${window.innerHeight}` : 'unknown';

  return `${os} · ${browser} · ${screenPart}`;
}

function getDisplayMode(): string {
  if (typeof window === 'undefined') return 'browser';
  const standalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;
  return standalone ? 'installed-pwa' : 'browser';
}

export function buildProblemReportText(opts?: { themeMode?: string }): string {
  const online =
    typeof navigator !== 'undefined' ? (navigator.onLine ? 'online' : 'offline') : 'unknown';
  const lines = [
    'Hi Danish,',
    '',
    'I ran into a problem in Task Library:',
    '(Please describe what happened — do not include private personal details.)',
    '',
    '--- App info (no personal data) ---',
    `Version: v${APP_VERSION}`,
    `Device: ${getShortDeviceLabel()}`,
    `Mode: ${getDisplayMode()}`,
    `Connection: ${online}`,
  ];
  if (opts?.themeMode) {
    lines.push(`Theme: ${opts.themeMode}`);
  }
  return lines.join('\n');
}

export function buildProblemReportMailto(opts?: { themeMode?: string }): string {
  const subject = encodeURIComponent(`Task Library v${APP_VERSION} — Problem report`);
  const body = encodeURIComponent(buildProblemReportText(opts));
  return `mailto:${SUPPORT_EMAIL}?subject=${subject}&body=${body}`;
}
