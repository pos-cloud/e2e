import { expect, Locator, Page } from '@playwright/test';

export const CHEQUE = 'Cheque de Terceros';
/** Lo crea el alta de una base AR. */
export const BANCO = 'Banco de la Nación Argentina';
export const TITULAR = 'Prueba E2E';

export type Cheque = {
  numero: string;
  /** YYYY-MM-DD, como lo pide el input date. */
  vencimiento: string;
  /** DD/MM/YYYY, como lo muestran las tablas. */
  vencimientoUi: string;
};

/** Número único por corrida y vencimiento a 15 días. */
export function nuevoCheque(): Cheque {
  const fecha = new Date();
  fecha.setDate(fecha.getDate() + 15);
  const dd = String(fecha.getDate()).padStart(2, '0');
  const mm = String(fecha.getMonth() + 1).padStart(2, '0');
  const yyyy = fecha.getFullYear();

  return {
    numero: Date.now().toString().slice(-8),
    vencimiento: `${yyyy}-${mm}-${dd}`,
    vencimientoUi: `${dd}/${mm}/${yyyy}`,
  };
}

export function modalFormaDePago(page: Page): Locator {
  return page.locator('.modal-content').filter({ has: page.getByRole('heading', { name: 'Forma de pago' }) });
}

export function tablaDePagos(modal: Locator): Locator {
  return modal.locator('table.table-striped');
}

export function pagosCargados(modal: Locator): Locator {
  return tablaDePagos(modal).locator('tbody tr');
}

export async function abrirCobro(page: Page): Promise<{ modal: Locator; total: number }> {
  await page.locator('.btn-action.enabled', { hasText: 'Cobrar' }).click();
  const modal = modalFormaDePago(page);
  await expect(modal).toBeVisible({ timeout: 30_000 });

  const total = Number(await modal.locator('input[name="transactionAmount"]').inputValue());
  expect(total).toBeGreaterThan(0);
  return { modal, total };
}

export async function elegirMedio(modal: Locator, medio: string): Promise<void> {
  await modal.getByRole('button', { name: medio, exact: true }).click();
  await expect(modal.getByRole('button', { name: medio, exact: true })).toHaveClass(/btn-primary/);
}

/** Carga un pago sin detalle de cheque y espera que aparezca en la lista. */
export async function cargarPago(modal: Locator, medio: string, importe: number): Promise<void> {
  const antes = await pagosCargados(modal).count();
  await elegirMedio(modal, medio);
  const aPagar = modal.locator('input[name="amountToPay"]');
  await aPagar.fill(String(importe));
  await aPagar.blur();
  await modal.getByRole('button', { name: 'Guardar' }).click();
  await expect(pagosCargados(modal)).toHaveCount(antes + 1, { timeout: 30_000 });
}

/** Carga un cheque de terceros recibido. Si cubre el total, el modal se cierra. */
export async function cargarChequeRecibido(page: Page, modal: Locator, cheque: Cheque, importe: number): Promise<void> {
  await elegirMedio(modal, CHEQUE);
  await expect(modal.getByText('Datos del cheque:')).toBeVisible();

  const aPagar = modal.locator('input[name="amountToPay"]');
  await aPagar.fill(String(importe));
  await aPagar.blur();
  await modal.locator('input[name="number"]').fill(cheque.numero);
  await modal.locator('input[name="expirationDate"]').first().fill(cheque.vencimiento);
  await modal.locator('input[name="titular"]').fill(TITULAR);

  const banco = modal.locator('input[name="bank"]').first();
  await banco.fill('Nación');
  await page.getByRole('option', { name: new RegExp(BANCO) }).click();
  await expect(banco).toHaveValue(BANCO);

  await modal.getByRole('button', { name: 'Guardar' }).click();
}

export async function eliminarPago(page: Page, modal: Locator, fila: Locator): Promise<void> {
  const antes = await pagosCargados(modal).count();
  await fila.getByTitle('Eliminar').click();

  const confirmar = page.locator('.modal-content').filter({
    has: page.getByRole('heading', { name: /Eliminar Movimiento/ }),
  });
  await expect(confirmar).toBeVisible({ timeout: 30_000 });
  await confirmar.getByRole('button', { name: 'Eliminar', exact: true }).click();
  await expect(confirmar).toBeHidden({ timeout: 30_000 });
  await expect(pagosCargados(modal)).toHaveCount(antes - 1, { timeout: 30_000 });
}

export function modalCartera(page: Page): Locator {
  return page.locator('.modal-content').filter({ hasText: 'Listado de Movimientos de Medios' });
}

/** Abre Buscar en Cartera con el cheque de terceros elegido. */
export async function buscarEnCartera(page: Page, modal: Locator): Promise<Locator> {
  await elegirMedio(modal, CHEQUE);
  await modal.getByRole('button', { name: 'Buscar en Cartera' }).click();
  const cartera = modalCartera(page);
  await expect(cartera).toBeVisible({ timeout: 30_000 });
  return cartera;
}

/** Si después de cobrar aparece el diálogo de impresión, lo cierra sin imprimir. */
export async function cerrarFinalizarSiAparece(page: Page): Promise<void> {
  const dialogo = page.getByRole('heading', { name: 'Finalizar Transacción' });
  try {
    await dialogo.waitFor({ state: 'visible', timeout: 15_000 });
  } catch {
    return;
  }
  await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await expect(dialogo).toBeHidden();
}

/** Texto de la celda de esa fila en la columna con ese encabezado. */
export async function celda(tabla: Locator, fila: Locator, encabezado: string): Promise<string> {
  const encabezados = (await tabla.locator('thead tr').first().locator('th').allInnerTexts()).map((t) => t.trim());
  const indice = encabezados.indexOf(encabezado);
  expect(indice, `columna ${encabezado} en ${encabezados.join(' | ')}`).toBeGreaterThanOrEqual(0);
  return fila.locator('td').nth(indice).innerText();
}

/** Abre el comprobante más reciente del listado y va a la pestaña de pagos. */
export async function verPagosDelUltimo(
  page: Page,
  listado: '/admin/ventas' | '/admin/compras',
  tipo: string
): Promise<{ tabla: Locator; filas: Locator }> {
  await page.goto(listado);
  const fila = page.locator('tbody tr', { hasText: tipo }).first();
  await expect(fila).toBeVisible({ timeout: 60_000 });
  await fila.getByTitle('Ver').click();

  const vista = page.locator('.modal-content').filter({ has: page.locator('h4.modal-title', { hasText: tipo }) });
  await expect(vista).toBeVisible({ timeout: 30_000 });
  await vista.getByRole('tab', { name: 'Método de pago', exact: true }).click();

  const tabla = vista.locator('.tab-pane.active table').first();
  await expect(tabla).toBeVisible({ timeout: 30_000 });
  return { tabla, filas: tabla.locator('tbody tr') };
}

/** Estado del cheque recibido, en Movimientos de Caja de ventas. */
export async function verEstadoCheque(page: Page, cheque: Cheque, estado: 'Disponible' | 'Cerrado'): Promise<void> {
  await page.goto('/entities/movements-of-cashes/venta');
  const fila = page.locator('tbody tr', { hasText: cheque.numero }).filter({ hasText: 'Ticket' });
  await expect(fila).toHaveCount(1, { timeout: 60_000 });
  await expect(fila).toContainText(estado);
}
