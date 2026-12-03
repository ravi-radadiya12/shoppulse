import puppeteer, { type Browser } from 'puppeteer';
import { LIMITS } from '../config/limits.js';
import { logger } from '../logger.js';
import { STORE_NAME } from './templates/layout.js';
import { esc } from './escape.js';

let browserPromise: Promise<Browser> | undefined;

/** One shared browser for all reports, launched on first use (plan §12.5). */
function getBrowser(): Promise<Browser> {
  if (!browserPromise) {
    const launching = puppeteer.launch({ headless: true });
    browserPromise = launching;
    launching.then(
      (browser) => {
        // If Chromium dies, the next report launches a fresh one.
        browser.on('disconnected', () => {
          if (browserPromise === launching) browserPromise = undefined;
        });
      },
      (err: unknown) => {
        logger.error({ err }, 'could not launch Chromium for reports');
        if (browserPromise === launching) browserPromise = undefined;
      },
    );
  }
  return browserPromise;
}

/** Closes the shared browser (server shutdown, tests). Safe to call when none is open. */
export async function closeBrowser(): Promise<void> {
  const current = browserPromise;
  browserPromise = undefined;
  if (!current) return;
  try {
    await (await current).close();
  } catch (err) {
    logger.warn({ err }, 'error closing the report browser');
  }
}

const FOOTER = (): string =>
  `<div style="width:100%;font-size:8px;color:#64748b;padding:0 14mm;display:flex;justify-content:space-between;` +
  `font-family:system-ui,-apple-system,Arial,sans-serif;">` +
  `<span>${esc(STORE_NAME)}</span><span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>`;

/** Renders HTML to an A4 PDF with a page-number footer. Rejects after `timeoutMs`. */
export async function htmlToPdf(
  html: string,
  timeoutMs: number = LIMITS.reportPdfTimeoutMs,
): Promise<Buffer> {
  const browser = await getBrowser();
  const page = await browser.newPage();
  try {
    // Reports are self-contained: no scripts and no network, so nothing in the HTML can reach out.
    await page.setJavaScriptEnabled(false);
    await page.setRequestInterception(true);
    page.on('request', (req) => {
      if (req.url().startsWith('data:') || req.url() === 'about:blank') void req.continue();
      else void req.abort();
    });
    await page.setContent(html, { waitUntil: 'load', timeout: timeoutMs });
    const pdf = await page.pdf({
      format: 'A4',
      printBackground: true,
      displayHeaderFooter: true,
      headerTemplate: '<span></span>',
      footerTemplate: FOOTER(),
      margin: { top: '16mm', bottom: '18mm', left: '14mm', right: '14mm' },
      timeout: timeoutMs,
    });
    return Buffer.from(pdf);
  } finally {
    await page.close().catch(() => undefined);
  }
}
