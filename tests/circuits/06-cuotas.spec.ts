import { expect, Locator, test } from '@playwright/test';

import { serverEnv } from '../../src/config';
import { iniciarSesion } from '../support/kiosco';
import { leerNegocio } from '../support/negocio-corrido';
import {
  abrirCobro,
  celda,
  cerrarFinalizarSiAparece,
  elegirMedio,
  verPagosDelUltimo,
} from '../support/pagos';
import { parsePrecioUi } from '../support/precio';
import { abrirTicketMostrador, escanearFideo } from '../support/venta';

test.skip(!serverEnv(), 'Corre en el runner dev, que lee /home/api-core/.env');

/** Lo crea el alta de la base: medio de pago con cuotas, sin cuenta corriente. */
const FINANCIADO = 'Financiado';
const CUOTAS = 3;

type Cuota = { numero: number; vencimiento: string; importe: number };

/** YYYY-MM-DD del input date a DD/MM/YYYY de las tablas. */
function fechaUi(fecha: string): string {
  const [yyyy, mm, dd] = fecha.split('-');
  return `${dd}/${mm}/${yyyy}`;
}

function mesesEntre(desde: string, hasta: string): number {
  const [y1, m1] = desde.split('-').map(Number);
  const [y2, m2] = hasta.split('-').map(Number);
  return (y2 - y1) * 12 + (m2 - m1);
}

/** Lee el plan de cuotas que arma el modal antes de grabarlo. */
async function leerPlan(modal: Locator): Promise<Cuota[]> {
  const financiacion = modal.locator('.box-finance');
  const numeros = financiacion.locator('input[name="quota"][readonly]');
  await expect(numeros).toHaveCount(CUOTAS, { timeout: 30_000 });

  const vencimientos = financiacion.locator('input[name="expirationDate"]');
  const importes = financiacion.locator('input[name="amountPaid"]');
  const plan: Cuota[] = [];
  for (let i = 0; i < CUOTAS; i++) {
    plan.push({
      numero: Number(await numeros.nth(i).inputValue()),
      vencimiento: await vencimientos.nth(i).inputValue(),
      importe: Number(await importes.nth(i).inputValue()),
    });
  }
  return plan;
}

test('vende un fideo en 3 cuotas y el ticket muestra cada cuota', async ({ page }) => {
  const negocio = leerNegocio();
  const password = serverEnv()!.passAdmin;

  const login = await iniciarSesion(page, negocio, password);
  expect(login.response.status(), JSON.stringify(login.body)).toBe(200);

  await abrirTicketMostrador(page);
  await escanearFideo(page, 1);

  const { modal, total } = await abrirCobro(page);
  await elegirMedio(modal, FINANCIADO);
  await expect(modal.locator('.box-finance')).toBeVisible();

  const aPagar = modal.locator('input[name="amountToPay"]');
  await aPagar.fill(String(total));
  await aPagar.blur();
  const cantidad = modal.locator('.box-finance input[formcontrolname="quota"]');
  await cantidad.fill(String(CUOTAS));
  await cantidad.blur();

  // El plan: cuotas 1, 2 y 3, una por mes, que suman el total (sin interés).
  const plan = await leerPlan(modal);
  expect(plan.map((cuota) => cuota.numero)).toEqual([1, 2, 3]);
  for (let i = 1; i < CUOTAS; i++) {
    expect(mesesEntre(plan[i - 1].vencimiento, plan[i].vencimiento)).toBe(1);
  }
  const sumaPlan = plan.reduce((suma, cuota) => suma + cuota.importe, 0);
  expect(sumaPlan).toBeCloseTo(total, 2);
  for (const cuota of plan) {
    expect(cuota.importe).toBeGreaterThan(0);
  }

  // Al grabar cubre el total: el modal se cierra y el ticket queda cerrado.
  await modal.getByRole('button', { name: 'Guardar' }).click();
  await expect(modal).toBeHidden({ timeout: 60_000 });
  await cerrarFinalizarSiAparece(page);

  // Vista del comprobante: una fila por cuota, con número, vencimiento, medio e importe.
  const vista = await verPagosDelUltimo(page, '/admin/ventas', 'Ticket');
  await expect(vista.filas).toHaveCount(CUOTAS);
  for (const cuota of plan) {
    const fila = vista.filas.filter({ hasText: fechaUi(cuota.vencimiento) });
    await expect(fila).toHaveCount(1);
    expect((await celda(vista.tabla, fila, 'Método')).trim()).toBe(FINANCIADO);
    expect((await celda(vista.tabla, fila, 'Cuota')).trim()).toBe(String(cuota.numero));
    expect(parsePrecioUi(await celda(vista.tabla, fila, 'Monto'))).toBeCloseTo(cuota.importe, 2);
  }
});
