// Structured server logs: one JSON object per line, always carrying the build's
// jobId when there is one, so a single search finds a build across Vercel, the
// worker ({"svc":"worker",…}) and Convex ({"svc":"convex",…}).
//
// Every event is also a Sentry structured log; level 'error' is additionally
// reported as a Sentry error (tagged with the jobId). Sentry is a
// no-op until SENTRY_DSN is set (see src/instrumentation.ts), so this is safe
// to call everywhere.

import * as Sentry from '@sentry/nextjs';

export type LogLevel = 'info' | 'warn' | 'error';
export type LogFields = Record<string, string | number | boolean | null | undefined>;

/** The line's own keys: a field of the same name is dropped, so no caller can make a line claim
 *  to be the worker's or Convex's (svc), or another event or time. */
const RESERVED = new Set(['svc', 'event', 'ts']);

/** The JSON line for an event; undefined fields (and fields named svc, event or ts) are dropped. Pure, for tests. */
export function formatLogLine(event: string, fields: LogFields = {}, now: number = Date.now()): string {
  const clean: Record<string, string | number | boolean | null> = {};
  for (const [k, v] of Object.entries(fields)) if (v !== undefined && !RESERVED.has(k)) clean[k] = v;
  return JSON.stringify({ svc: 'vercel', event, ts: now, ...clean });
}

export function logEvent(event: string, fields: LogFields = {}, opts: { level?: LogLevel; error?: unknown } = {}): void {
  const level = opts.level ?? 'info';
  const line = formatLogLine(event, opts.error === undefined ? fields : { ...fields, error: errorMessage(opts.error) });
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.log(line);

  // The same event as a Sentry structured log (no-op until Sentry is initialised),
  // so the route's and the worker's lines for one jobId are searchable together.
  const attributes: Record<string, string | number | boolean> = { svc: 'vercel' };
  for (const [k, v] of Object.entries(fields)) if (v !== undefined && v !== null && !RESERVED.has(k)) attributes[k] = v;
  if (opts.error !== undefined) attributes.error = errorMessage(opts.error);
  Sentry.logger[level](event, attributes);

  if (level === 'error') {
    Sentry.withScope((scope) => {
      if (typeof fields.jobId === 'string') scope.setTag('job_id', fields.jobId);
      scope.setTag('event', event);
      scope.setContext('fields', fields);
      if (opts.error instanceof Error) Sentry.captureException(opts.error);
      else Sentry.captureMessage(opts.error === undefined ? event : `${event}: ${errorMessage(opts.error)}`, 'error');
    });
  }
}

function errorMessage(err: unknown): string {
  let message: string;
  try {
    message = String(err instanceof Error ? err.message : err);
  } catch {
    // String() throws on an object with no prototype or a throwing toString; logging a failure must not.
    message = 'unprintable error value';
  }
  return message.slice(0, 500);
}
