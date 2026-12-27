const BUG_REPORT_EMAIL = 'info@amaffiotto.dev';

/** Builds a safely encoded `mailto:` link for lightweight zero-cost bug reporting. */
export function buildBugReportMailto(subject: string, body: string): string {
  const params = new URLSearchParams();
  params.set('subject', subject);
  params.set('body', body);
  // URLSearchParams encodes spaces as '+'; mail clients expect '%20' in mailto bodies.
  const query = params.toString().replace(/\+/g, '%20');
  return `mailto:${BUG_REPORT_EMAIL}?${query}`;
}
