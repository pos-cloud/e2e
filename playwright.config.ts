import { defineConfig, devices } from '@playwright/test';

import { testing } from './src/config';

const browser = {
  ...devices['Desktop Chrome'],
  baseURL: testing.webURL,
  /** Como el navegador de un cliente. El runner está en UTC y las fechas se graban a medianoche del navegador. */
  timezoneId: 'America/Argentina/Buenos_Aires',
  trace: 'retain-on-failure' as const,
  screenshot: 'only-on-failure' as const,
  video: 'on' as const,
};

/** Cada circuito espera al anterior. Si uno falla, los siguientes no corren. */
function circuito(name: string, file: string, after: string) {
  return {
    name,
    dependencies: [after],
    testDir: './tests/circuits',
    testMatch: file,
    fullyParallel: false,
    use: browser,
  };
}

export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  forbidOnly: true,
  retries: 1,
  workers: 1,
  timeout: 300_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  projects: [
    {
      name: 'registrar',
      testDir: './tests/setup',
      retries: 0,
      use: browser,
    },
    circuito('01-inventario', '01-stock-inventario.spec.ts', 'registrar'),
    circuito('02-abrir-caja', '02-abrir-caja.spec.ts', '01-inventario'),
    circuito('08-lista-precios', '08-lista-precios-pos.spec.ts', '02-abrir-caja'),
    circuito('03-venta', '03-venta-tres-scans.spec.ts', '08-lista-precios'),
    circuito('04-venta-descuento', '04-venta-descuento.spec.ts', '03-venta'),
    circuito('05-pagos-cheques', '05-pagos-cheques.spec.ts', '04-venta-descuento'),
    circuito('06-cuotas', '06-cuotas.spec.ts', '05-pagos-cheques'),
    circuito('07-cerrar-caja', '07-cerrar-caja.spec.ts', '06-cuotas'),
  ],
});
