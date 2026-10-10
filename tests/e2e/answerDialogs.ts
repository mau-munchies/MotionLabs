import type { Page } from '@playwright/test';
/** Keep legacy flows automatic; interaction and cancellation are exercised explicitly in ui-kit.spec. */
export async function answerDialogs(page: Page, options: { prompt?: string } = {}) {
  await page.exposeBinding('__answerAppDialog', async () => {
    const input = page.getByTestId('dialog-input');
    if (await input.count()) await input.fill(options.prompt ?? '');
    await page.getByTestId('dialog-ok').click();
  });
  const watch = () => {
    const seen = new WeakSet<Element>();
    const check = () => {
      const form = document.querySelector('[data-testid="app-dialog"]');
      if (!form || seen.has(form)) return;
      seen.add(form);
      void (window as unknown as { __answerAppDialog: () => Promise<void> }).__answerAppDialog();
    };
    const start = () => { new MutationObserver(check).observe(document.documentElement, { childList: true, subtree: true }); check(); };
    if (document.documentElement) start(); else document.addEventListener('DOMContentLoaded', start, { once: true });
  };
  await page.addInitScript(watch);
  if (page.url() !== 'about:blank') await page.evaluate(watch);
  // The browser's unload protection is intentionally still native.
  page.on('dialog', d => d.type() === 'beforeunload' ? d.accept() : d.dismiss());
}
