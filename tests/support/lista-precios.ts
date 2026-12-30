import { expect, Locator, Page } from '@playwright/test';

import { DESCRIPCION } from './fideo';
import { parsePrecioUi } from './precio';

export const LISTA_A = { nombre: 'E2E Lista 10', porcentaje: '10' };
export const LISTA_B = { nombre: 'E2E Lista 20', porcentaje: '20' };

/** Precio de lista dinámica sobre precio final: venta × (1 + porcentaje/100). */
export function precioConPorcentaje(precioVenta: number, porcentaje: string): number {
  return Math.round(precioVenta * (1 + Number(porcentaje) / 100) * 100) / 100;
}

/** Alta de una lista dinámica de precio final, desde Configuraciones. */
export async function crearListaPorcentaje(page: Page, nombre: string, porcentaje: string): Promise<void> {
  await page.goto('/entities/price-list');
  await expect(page.locator('.datatable-title')).toHaveText('Lista de precios', { timeout: 60_000 });

  const existente = page.locator('tbody tr', { hasText: nombre });
  if ((await existente.count()) > 0) {
    return;
  }

  await page.getByRole('button', { name: 'Agregar' }).click();
  await expect(page).toHaveURL(/\/entities\/price-list\/add/, { timeout: 30_000 });
  await expect(page.locator('#name')).toBeVisible({ timeout: 30_000 });

  await page.locator('#name').fill(nombre);
  await page.locator('#percentage').fill(porcentaje);
  await page.getByRole('button', { name: 'Guardar' }).click();

  await expect(page).toHaveURL(/\/entities\/price-list(?:\?|$)/, { timeout: 60_000 });
  await expect(page.locator('tbody tr', { hasText: nombre })).toBeVisible({ timeout: 30_000 });
}

/** El POS lee la vista al construir la pantalla. Hay que grabarla antes de entrar a la venta. */
export async function asegurarVistaLista(page: Page): Promise<void> {
  await page.evaluate(() => localStorage.setItem('posBrowseViewMode', 'list'));
}

export function tablaListaPos(page: Page): Locator {
  return page.locator('.pos-list-table');
}

export function filaFideoLista(page: Page): Locator {
  return tablaListaPos(page).locator('tbody tr', { hasText: DESCRIPCION }).first();
}

/**
 * En lista, add-sale-order llama showArticles y filterItem: las filas quedan visibles
 * al abrir el ticket, sin entrar a un rubro.
 */
export async function mostrarFilasFideo(page: Page): Promise<Locator> {
  const tabla = tablaListaPos(page);
  await expect(tabla).toBeVisible({ timeout: 60_000 });
  await expect(tabla.locator('thead th', { hasText: 'Precio' })).toBeVisible({ timeout: 30_000 });

  const fila = filaFideoLista(page);
  await expect(fila).toBeVisible({ timeout: 60_000 });
  return fila;
}

export async function aplicarLista(page: Page, nombre: string): Promise<void> {
  await page.locator('button.chip', { hasText: 'Lista de Precio' }).click();
  const modal = page.locator('.modal-content').filter({
    has: page.getByRole('heading', { name: 'Seleccionar Lista de Precios' }),
  });
  await expect(modal).toBeVisible({ timeout: 30_000 });
  await modal.getByRole('button', { name: nombre }).click();
  await modal.getByRole('button', { name: 'Cambiar' }).click();
  await expect(modal).toBeHidden({ timeout: 30_000 });
}

/** Columna Precio de la fila en vista lista: venta, o el de lista si hay lista. */
export async function leerPrecioColumnaLista(page: Page, fila: Locator): Promise<number> {
  const tabla = tablaListaPos(page);
  const encabezados = (await tabla.locator('thead tr').first().locator('th').allInnerTexts()).map((t) => t.trim());
  const indice = encabezados.indexOf('Precio');
  expect(indice, `columna Precio en ${encabezados.join(' | ')}`).toBeGreaterThanOrEqual(0);

  const celda = fila.locator('td').nth(indice);
  await expect(celda).toBeVisible({ timeout: 30_000 });
  return parsePrecioUi(await celda.innerText());
}

/** Deja el ticket anulado para no mover el stock que usan las ventas siguientes. */
export async function anularTicket(page: Page): Promise<void> {
  await page.locator('.btn-action.enabled', { hasText: 'Anular' }).click();
  const modal = page.locator('.modal-content').filter({
    has: page.getByRole('heading', { name: 'Eliminar Transacción' }),
  });
  await expect(modal).toBeVisible({ timeout: 30_000 });
  await modal.getByRole('button', { name: 'Eliminar' }).click();
  await expect(modal).toBeHidden({ timeout: 60_000 });
}
