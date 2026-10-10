import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/?ui=kit');
  await expect(page.getByRole('heading', { name: 'Motionlabs · Componentes' })).toBeVisible();
});

test('menu supports arrows, disabled items, Home/End, type-ahead, dismiss and focus restoration', async ({ page }) => {
  const trigger = page.getByRole('button', { name: 'Ações', exact: true });
  await trigger.click();
  await expect(page.getByRole('menuitem', { name: 'Abrir' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('menuitem', { name: 'Duplicar' })).toBeFocused();
  await page.keyboard.press('End');
  await expect(page.getByRole('menuitem', { name: 'Excluir' })).toBeFocused();
  await page.keyboard.press('Home');
  await expect(page.getByRole('menuitem', { name: 'Abrir' })).toBeFocused();
  await page.keyboard.press('d');
  await expect(page.getByRole('menuitem', { name: 'Duplicar' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await trigger.click();
  await page.getByRole('heading', { name: 'Motionlabs · Componentes' }).click();
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test('prompt traps focus, validates, submits Enter, cancels Escape; destructive confirmation defaults to cancel', async ({ page }) => {
  const trigger = page.getByRole('button', { name: 'Pedir nome' });
  await trigger.click();
  const input = page.getByTestId('dialog-input');
  await expect(input).toBeFocused();
  await input.fill('');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alert')).toHaveText('Digite um nome.');
  await input.fill('Novo nome');
  await page.getByTestId('dialog-ok').focus();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Fechar', exact: true })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(page.getByTestId('dialog-ok')).toBeFocused();
  await input.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('kit-result')).toHaveText('Novo nome');
  await expect(trigger).toBeFocused();
  await trigger.click();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('kit-result')).toHaveText('cancelado');
  await expect(trigger).toBeFocused();
  await page.getByRole('button', { name: 'Confirmar exclusão' }).click();
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await expect(page.getByTestId('dialog-cancel')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('kit-result')).toHaveText('false');
});

test('tabs use arrow selection; switch Space does not start playback; popover focuses and dismisses', async ({ page }) => {
  await page.getByRole('tab', { name: 'Design' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Animação' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tabpanel')).toHaveText('Propriedades de animação');
  await page.getByRole('switch').focus();
  await page.keyboard.press('Space');
  await expect(page.getByRole('switch')).toHaveAttribute('aria-checked', 'true');
  expect(await page.evaluate(() => (window as any).__editor.getState().playing)).toBe(false);
  await page.getByRole('button', { name: 'Ajustes', exact: true }).click();
  await expect(page.getByLabel('Intensidade')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Ajustes', exact: true })).toBeFocused();
});

test('number field rejects invalid input; commits comma, arrows, scrub modifiers and Escape', async ({ page }) => {
  const input = page.getByTestId('kit-number'), value = page.getByTestId('kit-value');
  await input.fill('abc');
  await page.keyboard.press('Enter');
  await expect(input).toHaveAttribute('aria-invalid', 'true');
  await expect(value).toHaveText('10');
  await page.getByRole('heading', { name: 'Motionlabs · Componentes' }).click();
  await expect(input).toHaveValue('abc');
  await input.fill('12,5');
  await page.keyboard.press('Enter');
  await expect(value).toHaveText('12.5');
  await input.focus();
  await page.keyboard.press('Alt+ArrowUp');
  await expect(value).toHaveText('12.6');
  await input.fill('999');
  await page.keyboard.press('Escape');
  await expect(value).toHaveText('12.6');
  await expect(input).toHaveValue('12.6');
  const label = page.locator('.ui-kit .scrub');
  const box = (await label.boundingBox())!;
  await page.mouse.move(box.x + 5, box.y + 5);
  await page.keyboard.down('Alt');
  await page.mouse.down();
  await page.mouse.move(box.x + 25, box.y + 5);
  await page.mouse.up();
  await page.keyboard.up('Alt');
  await expect(value).toHaveText('14.6');
});

test('tooltip waits, opens over disabled controls, and disappears on click', async ({ page }) => {
  await page.clock.install();
  await page.clock.pauseAt(new Date());
  const button = page.getByRole('button', { name: 'Capturar quadro', exact: true }).last();
  await button.hover();
  await page.clock.runFor(399);
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  await page.clock.runFor(1);
  await expect(page.getByRole('tooltip')).toContainText('Capturar quadro');
  await button.click();
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  await page.getByRole('button', { name: 'Salvamento indisponível' }).hover();
  await page.clock.runFor(400);
  await expect(page.getByRole('tooltip')).toHaveText('Salvamento indisponível');
});

test('toasts expire after 5 s; errors persist, actions work, stack is bounded', async ({ page }) => {
  await page.clock.install();
  await page.clock.pauseAt(new Date());
  await page.getByRole('button', { name: 'Aviso temporário' }).click();
  await page.clock.runFor(4999);
  await expect(page.getByTestId('toast')).toHaveCount(1);
  await page.clock.runFor(1);
  await expect(page.getByTestId('toast')).toHaveCount(0);
  await page.getByRole('button', { name: 'Aviso de erro' }).click();
  await page.clock.runFor(6000);
  await expect(page.getByTestId('toast')).toHaveCount(1);
  await page.getByRole('button', { name: 'Tentar de novo' }).click();
  await expect(page.getByTestId('kit-result')).toHaveText('tentou');
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Aviso de erro' }).click();
  await expect(page.getByTestId('toast')).toHaveCount(3);
});
