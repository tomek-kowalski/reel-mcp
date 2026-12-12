import type { Page, Route } from 'playwright';
import type { RecordingConfig } from '../../schemas/src/recording.ts';

/**
 * Words on buttons/links that indicate an irreversible action (orders, payments, publishing,
 * deletion, sending messages), in English, Polish and German.
 */
export const RISKY_ACTION =
  /\b(buy|purchase|pay|checkout|check out|place order|order now|submit order|confirm order|complete order|subscribe|donate|delete|remove account|publish|post now|send|submit)\b|(kup|kupuję|zamów|zamawiam|zapłać|płacę|zapłacę|usuń|opublikuj|wyślij|subskrybuj|kaufen|bestellen|bezahlen|zahlungspflichtig|löschen|veröffentlichen|absenden|senden|abonnieren)/i;

/** URLs that should never be requested during a recording. */
export const DENIED_URL = /(\/checkout|\/order-received|\/payment|\/pay\/|stripe\.com\/v\d|paypal\.com|przelewy24|payu\.|klarna\.com|\/wp-admin\/post\.php|\/wp-json\/wc\/store\/v1\/checkout|graph\.facebook\.com\/.*\/(feed|media_publish))/i;

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export interface SafetyLog {
  blockedRequests: Array<{ method: string; url: string; reason: string }>;
}

/** Installs request interception that aborts mutating and denied requests. */
export async function installRequestGuard(page: Page, safety: RecordingConfig['safety'], log: SafetyLog): Promise<void> {
  const allow = safety.allowRequests.map((p) => new RegExp(p));
  const deny = [DENIED_URL, ...safety.denyUrls.map((p) => new RegExp(p))];
  await page.route('**/*', async (route: Route) => {
    const req = route.request();
    const url = req.url();
    const method = req.method().toUpperCase();
    if (deny.some((d) => d.test(url)) && !allow.some((a) => a.test(url))) {
      log.blockedRequests.push({ method, url, reason: 'denied URL' });
      return route.abort('blockedbyclient');
    }
    if (safety.blockMutatingRequests && !SAFE_METHODS.has(method) && !allow.some((a) => a.test(url))) {
      log.blockedRequests.push({ method, url, reason: 'mutating request' });
      return route.abort('blockedbyclient');
    }
    return route.fallback();
  });
}

/** Describes the element for the risky-click check (text, label, form action, submit type). */
export async function describeTarget(page: Page, selector: string): Promise<{ text: string; isSubmit: boolean; formAction: string }> {
  return page.locator(selector).first().evaluate((el) => {
    const h = el as HTMLElement & { value?: string; type?: string; form?: HTMLFormElement | null };
    const text = [h.innerText, h.getAttribute('aria-label'), h.getAttribute('title'), h.value].filter(Boolean).join(' ').slice(0, 200);
    const isSubmit = (h.tagName === 'BUTTON' && (h.type === 'submit' || !h.getAttribute('type')) && Boolean(h.closest('form'))) || (h.tagName === 'INPUT' && h.type === 'submit');
    const form = h.closest('form');
    return { text, isSubmit, formAction: form?.getAttribute('action') ?? '' };
  });
}

export function isRiskyTarget(t: { text: string; isSubmit: boolean; formAction: string }): string | null {
  if (RISKY_ACTION.test(t.text)) return `label "${t.text.trim().slice(0, 60)}" looks like an irreversible action`;
  if (t.isSubmit && /(checkout|order|pay|cart|login|register|comment|contact)/i.test(t.formAction)) return `submits a form to "${t.formAction}"`;
  return null;
}
