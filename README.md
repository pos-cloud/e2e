# e2e

Pruebas de regresión de POS Cloud contra testing.

- Front: `https://dev.poscloud.ar`
- API: `https://d-api-v2.poscloud.ar`

Corren en el runner `dev` de GitHub, el mismo servidor del entorno de testing. La clave del usuario `admin` se lee de `/home/api-core/.env` (`PASS_ADMIN`). No hay un `.env` propio de este repo.

## Entrega

En este repo **no se abre pull request**. Los cambios de circuitos se hacen **push directo a `main`**. El workflow corre con ese push.

## Carpetas

```text
tests/setup/      registra un kiosco, una sola vez por corrida
tests/support/    lo que comparten el alta y los circuitos
tests/circuits/   un archivo por circuito. Van en orden y no en paralelo: 01-inventario, 02-abrir-caja, 08-lista-precios, 03-venta-tres-scans, 04-venta-descuento, 05-pagos-cheques, 06-cuotas, 07-cerrar-caja
```

Cada corrida entra por `https://dev.poscloud.ar`, como lo haría una prueba manual. Registra un negocio cuyo nombre empieza con `e2e` y lo anota en el resumen. Los circuitos usan esa misma base. No se borra al terminar: en testing, ops las borra todos los días a las 5:00. El alta marca todas las integraciones y módulos de un kiosco. `01-stock-inventario` cuenta el producto `00001` (FIDEOS TALLARINES 500 GR) y deja el stock en 6, lo justo para las ventas de la corrida. `02-abrir-caja` abre la caja con $1000 en efectivo. `08-lista-precios` corre con la caja abierta y el stock todavía en 6: crea dos listas con porcentaje, abre una venta en vista lista, lee la columna Precio de la fila del fideo (el de venta), aplica la primera y comprueba que esa columna pase al precio de esa lista y que el ticket cobre ese mismo precio; al pasar a la segunda lista, la columna y la línea ya cargada se actualizan sin recargar. El alta del kiosco no trae listas, así que el circuito las crea en el backoffice. Anula el ticket al terminar para no mover stock; el alta no marca `allowSaleWithoutStock`, y las ventas siguientes dejan el fideo en 0. `03-venta-tres-scans` vende tres unidades del mismo producto (tres scans) y comprueba stock 3. `04-venta-descuento` vende una unidad con 10% de descuento (total ≈ precio×0.9) y comprueba stock 2. `05-pagos-cheques` vende una unidad más: carga y borra un efectivo de $1, cobra con un Cheque de Terceros y revisa la pestaña de pagos del ticket. Después hace un Pago a Proveedor con ese cheque desde cartera: no deja cargarlo dos veces, al borrarlo vuelve a cartera con los mismos datos, y el Pago cierra con el cheque y una transferencia de $1. Necesita que el alta de la base deje Cheque de Terceros con entrada y salida y cree los bancos de Argentina (api-core). `06-cuotas` vende la última unidad con el medio Financiado en 3 cuotas: revisa que el plan sean cuotas 1, 2 y 3, una por mes, que suman el total, y que la pestaña de pagos del ticket muestre cada cuota con su vencimiento, medio e importe. Necesita el medio de pago Financiado del alta (api-core). `07-cerrar-caja` cierra esa caja.

## En el runner

El workflow `.github/workflows/e2e.yml` se dispara con un push a `main` y también a mano. El runner es Debian 11 y Playwright ya no instala Chromium ahí, así que las pruebas corren en la imagen `mcr.microsoft.com/playwright:v1.64.0-jammy`, que trae el navegador. El contenedor lee `/home/api-core/.env` del servidor.

El reporte se publica en GitHub Pages e incluye el video de las pruebas que abren el navegador. El link queda en la corrida, en el environment `github-pages`, y cada corrida reemplaza el anterior. El repo tiene que ser público y Pages tiene que estar en Source: GitHub Actions.

## En la máquina local

Sin el archivo del servidor, el alta y los circuitos no corren.

```bash
npm install
npx playwright install chromium
npm test
```
