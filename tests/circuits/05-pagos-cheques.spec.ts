import { expect, Locator, Page, test } from '@playwright/test';

import { serverEnv } from '../../src/config';
import { iniciarSesion } from '../support/kiosco';
import { leerNegocio } from '../support/negocio-corrido';
import {
  abrirCobro,
  BANCO,
  celda,
  buscarEnCartera,
  Cheque,
  CHEQUE,
  cargarChequeRecibido,
  cargarPago,
  cerrarFinalizarSiAparece,
  eliminarPago,
  modalFormaDePago,
  nuevoCheque,
  pagosCargados,
  tablaDePagos,
  verEstadoCheque,
  verPagosDelUltimo,
} from '../support/pagos';
import { parsePrecioUi } from '../support/precio';
import { abrirTicketMostrador, escanearFideo } from '../support/venta';

test.skip(!serverEnv(), 'Corre en el runner dev, que lee /home/api-core/.env');

/** Pago a Proveedor desde compras, por el importe indicado. Deja abierta la forma de pago. */
async function abrirPagoAProveedor(page: Page, importe: number): Promise<Locator> {
  await page.goto('/pos/mostrador/compra');
  const nuevo = page.locator('button:visible', { hasText: 'Nuevo' }).first();
  await expect(nuevo).toBeEnabled({ timeout: 60_000 });
  await nuevo.click();
  await page.getByRole('button', { name: 'Pago', exact: true }).click();

  const proveedor = page.locator('.modal-content tbody tr', { hasText: 'Proveedor' }).first();
  await expect(proveedor).toBeVisible({ timeout: 30_000 });
  await proveedor.locator('td').nth(1).click();

  const pago = page.locator('.modal-content').filter({ has: page.getByRole('heading', { name: 'Pago', exact: true }) });
  await expect(pago).toBeVisible({ timeout: 30_000 });
  const total = pago.locator('input[name="totalPrice"]');
  await total.fill(String(importe));
  await total.blur();
  await pago.getByRole('button', { name: 'Siguiente' }).click();

  const modal = modalFormaDePago(page);
  await expect(modal).toBeVisible({ timeout: 30_000 });
  return modal;
}

function filaCheque(lista: Locator, cheque: Cheque): Locator {
  return lista.filter({ hasText: CHEQUE }).filter({ hasText: cheque.numero });
}

test('cobra con cheque, lo usa desde cartera para pagar y revisa los pagos de cada comprobante', async ({ page }) => {
  const negocio = leerNegocio();
  const password = serverEnv()!.passAdmin;
  const cheque = nuevoCheque();

  const login = await iniciarSesion(page, negocio, password);
  expect(login.response.status(), JSON.stringify(login.body)).toBe(200);

  // Cargar un pago: un efectivo chico queda grabado y se ve al volver a Cobrar.
  await abrirTicketMostrador(page);
  await escanearFideo(page, 1);

  let cobro = await abrirCobro(page);
  const total = cobro.total;
  await cargarPago(cobro.modal, 'Efectivo', 1);
  await cobro.modal.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await expect(cobro.modal).toBeHidden();

  cobro = await abrirCobro(page);
  expect(cobro.total).toBe(total);
  const efectivo = pagosCargados(cobro.modal).filter({ hasText: 'Efectivo' });
  await expect(pagosCargados(cobro.modal)).toHaveCount(1, { timeout: 30_000 });
  expect(parsePrecioUi(await celda(tablaDePagos(cobro.modal), efectivo, 'Monto'))).toBe(1);

  // Eliminarlo deja el cobro como estaba.
  await eliminarPago(page, cobro.modal, efectivo);
  await expect(cobro.modal.locator('input[name="transactionAmount"]')).toHaveValue(String(total));

  // Cobra el total con un cheque de terceros, que queda en cartera.
  await cargarChequeRecibido(page, cobro.modal, cheque, total);
  await expect(cobro.modal).toBeHidden({ timeout: 60_000 });
  await cerrarFinalizarSiAparece(page);
  await verEstadoCheque(page, cheque, 'Disponible');

  // Vista del comprobante: solo el cheque, con su detalle; el efectivo borrado no aparece.
  let vista = await verPagosDelUltimo(page, '/admin/ventas', 'Ticket');
  await expect(vista.filas).toHaveCount(1);
  const chequeTicket = filaCheque(vista.filas, cheque);
  await expect(chequeTicket).toHaveCount(1);
  expect(await celda(vista.tabla, chequeTicket, 'Banco')).toBe(BANCO);
  expect(await celda(vista.tabla, chequeTicket, 'Vencimiento')).toBe(cheque.vencimientoUi);
  expect(parsePrecioUi(await celda(vista.tabla, chequeTicket, 'Monto'))).toBeCloseTo(total, 2);
  await expect(vista.filas.filter({ hasText: 'Efectivo' })).toHaveCount(0);

  // Cheque de cartera: un Pago a Proveedor por el cheque más $1.
  const salida = await abrirPagoAProveedor(page, Math.round((total + 1) * 100) / 100);
  let cartera = await buscarEnCartera(page, salida);
  const enCartera = cartera.locator('tbody tr', { hasText: cheque.numero });
  await expect(enCartera).toHaveCount(1, { timeout: 30_000 });
  await expect(enCartera).toContainText(BANCO);
  await expect(enCartera).toContainText(cheque.vencimientoUi);
  expect(parsePrecioUi(await enCartera.locator('td').last().innerText())).toBeCloseTo(total, 2);
  await enCartera.locator('td').nth(1).click();
  await cartera.getByRole('button', { name: 'Aceptar' }).click();
  await expect(cartera).toBeHidden();

  const usado = filaCheque(pagosCargados(salida), cheque);
  await expect(usado).toHaveCount(1, { timeout: 30_000 });
  expect(parsePrecioUi(await celda(tablaDePagos(salida), usado, 'Monto'))).toBeCloseTo(total, 2);

  // Cheque repetido: ya no está disponible para cargarlo otra vez.
  cartera = await buscarEnCartera(page, salida);
  await expect(cartera.getByText('No se encontraron movimientos')).toBeVisible({ timeout: 30_000 });
  await expect(cartera.locator('tbody tr', { hasText: cheque.numero })).toHaveCount(0);
  await cartera.getByRole('button', { name: 'Cerrar' }).click();
  await expect(cartera).toBeHidden();
  await expect(filaCheque(pagosCargados(salida), cheque)).toHaveCount(1);

  // Borrarlo del comprobante lo devuelve a cartera con los mismos datos.
  await eliminarPago(page, salida, usado);
  cartera = await buscarEnCartera(page, salida);
  const devuelto = cartera.locator('tbody tr', { hasText: cheque.numero });
  await expect(devuelto).toHaveCount(1, { timeout: 30_000 });
  await expect(devuelto).toContainText(BANCO);
  await expect(devuelto).toContainText(cheque.vencimientoUi);
  expect(parsePrecioUi(await devuelto.locator('td').last().innerText())).toBeCloseTo(total, 2);

  // Lo vuelve a usar y completa con una transferencia.
  await devuelto.locator('td').nth(1).click();
  await cartera.getByRole('button', { name: 'Aceptar' }).click();
  await expect(cartera).toBeHidden();
  await expect(filaCheque(pagosCargados(salida), cheque)).toHaveCount(1, { timeout: 30_000 });
  await elegirTransferenciaYCerrar(page, salida);
  await verEstadoCheque(page, cheque, 'Cerrado');

  // Vista del Pago: el cheque y la transferencia, sin el cheque borrado.
  vista = await verPagosDelUltimo(page, '/admin/compras', 'Pago');
  await expect(vista.filas).toHaveCount(2);
  const chequePago = filaCheque(vista.filas, cheque);
  await expect(chequePago).toHaveCount(1);
  expect(await celda(vista.tabla, chequePago, 'Banco')).toBe(BANCO);
  expect(await celda(vista.tabla, chequePago, 'Vencimiento')).toBe(cheque.vencimientoUi);
  expect(parsePrecioUi(await celda(vista.tabla, chequePago, 'Monto'))).toBeCloseTo(total, 2);
  await expect(vista.filas.filter({ hasText: 'Transferencia' })).toHaveCount(1);
});

/** Completa el $1 que falta. Al cubrir el total, el modal se cierra y el Pago queda cerrado. */
async function elegirTransferenciaYCerrar(page: Page, modal: Locator): Promise<void> {
  await modal.getByRole('button', { name: 'Transferencia', exact: true }).click();
  const aPagar = modal.locator('input[name="amountToPay"]');
  await aPagar.fill('1');
  await aPagar.blur();
  await modal.getByRole('button', { name: 'Guardar' }).click();
  await expect(modal).toBeHidden({ timeout: 60_000 });
  await cerrarFinalizarSiAparece(page);
}
