import { expect, test } from '@playwright/test';

import { serverEnv } from '../../src/config';
import { iniciarSesion } from '../support/kiosco';
import {
  anularTicket,
  aplicarLista,
  asegurarVistaLista,
  crearListaPorcentaje,
  leerPrecioColumnaLista,
  LISTA_A,
  LISTA_B,
  mostrarFilasFideo,
  precioConPorcentaje,
} from '../support/lista-precios';
import { leerNegocio } from '../support/negocio-corrido';
import { parsePrecioUi } from '../support/precio';
import { abrirTicketMostrador, lineasFideo } from '../support/venta';

test.skip(!serverEnv(), 'Corre en el runner dev, que lee /home/api-core/.env');

test('en vista lista la columna Precio sigue la lista y el ticket cobra ese precio', async ({ page }) => {
  const negocio = leerNegocio();
  const password = serverEnv()!.passAdmin;

  const login = await iniciarSesion(page, negocio, password);
  expect(login.response.status(), JSON.stringify(login.body)).toBe(200);

  // El alta del kiosco no crea listas. Hacen falta dos, con porcentaje distinto de 0.
  await crearListaPorcentaje(page, LISTA_A.nombre, LISTA_A.porcentaje);
  await crearListaPorcentaje(page, LISTA_B.nombre, LISTA_B.porcentaje);

  await asegurarVistaLista(page);
  await abrirTicketMostrador(page);

  let fila = await mostrarFilasFideo(page);

  // 1. Sin lista, la columna Precio de la fila es el de venta.
  const precioVenta = await leerPrecioColumnaLista(page, fila);
  expect(precioVenta).toBeGreaterThan(0);

  // 2. Aplicar lista 10%: Precio pasa a venta × 1,10 y ya no es el de venta.
  await aplicarLista(page, LISTA_A.nombre);
  fila = await mostrarFilasFideo(page);
  const precioListaA = precioConPorcentaje(precioVenta, LISTA_A.porcentaje);
  await expect
    .poll(async () => leerPrecioColumnaLista(page, fila), { timeout: 30_000 })
    .toBeCloseTo(precioListaA, 2);
  const precioListaAUi = await leerPrecioColumnaLista(page, fila);
  expect(precioListaAUi).not.toBeCloseTo(precioVenta, 2);

  // 3. Cargar el artículo: el precio de la línea del ticket coincide.
  await fila.click();
  const lineas = lineasFideo(page);
  await expect(lineas).toHaveCount(1, { timeout: 30_000 });
  const precioTicketListaA = parsePrecioUi(await lineas.first().locator('td').nth(2).innerText());
  expect(precioTicketListaA).toBeCloseTo(precioListaAUi, 2);

  // 4. Pasar a lista 20%: Precio y la línea cambian sin recargar.
  await aplicarLista(page, LISTA_B.nombre);
  fila = await mostrarFilasFideo(page);
  const precioListaB = precioConPorcentaje(precioVenta, LISTA_B.porcentaje);
  await expect
    .poll(async () => leerPrecioColumnaLista(page, fila), { timeout: 30_000 })
    .toBeCloseTo(precioListaB, 2);
  const precioListaBUi = await leerPrecioColumnaLista(page, fila);
  expect(precioListaBUi).not.toBeCloseTo(precioListaAUi, 2);

  await expect
    .poll(async () => parsePrecioUi(await lineas.first().locator('td').nth(2).innerText()), { timeout: 30_000 })
    .toBeCloseTo(precioListaBUi, 2);

  // 5. Anular el ticket.
  await anularTicket(page);
});
