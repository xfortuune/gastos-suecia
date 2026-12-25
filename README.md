# Gastos Suecia

Web app personal para llevar gastos en Suecia sobre una hoja de Google: tickets de Willys, ICA y Lidl producto por producto, importación de Revolut sin contar dos veces la misma compra, y ofertas de la semana de tus productos favoritos.

Funciona con Google Apps Script. No usa servidor propio, base de datos externa ni servicios de pago. Los datos se quedan en tu cuenta de Google.

## Qué hace

- Añadir gastos a mano y pasarlos por fórmula a la hoja anual.
- Leer tickets en PDF o foto, comprobar que cuadran con el total impreso y evitar duplicados.
- Importar el CSV de Revolut (SEK y EUR) y unir cada pago con su ticket. Si hay dudas, pregunta.
- Análisis por tienda, tipo de producto y evolución de precios.
- Ofertas públicas de ICA y Lidl, con precio por kilo, litro o unidad frente a lo que sueles pagar.

## Estado

| Parte | Estado |
|---|---|
| Lógica, deduplicación y cruce | Con tests automáticos |
| Lectores de tickets y Revolut | Probados solo con ejemplos inventados. Faltan tickets y CSV reales |
| Ofertas de ICA y Lidl | Lectura comprobada con las páginas reales del 25/12/2026 |
| Ofertas de Willys | Sin lectura automática. Se puede subir el folleto y corregirlo a mano |

La lectura de ofertas usa páginas públicas, como mucho dos veces por semana y tienda. Si una web la bloquea o cambia, la app lo dice y no muestra ofertas antiguas como actuales.

## Instalación

1. Instala [Node.js](https://nodejs.org) 20 o posterior y ejecuta `npm install`.
2. Activa la API de Apps Script en `script.google.com/home/usersettings`.
3. Ejecuta `npx clasp login` y crea un proyecto vinculado a **una copia** de tu hoja: `npx clasp create-script --title "Gastos Suecia" --parentId ID_DE_TU_COPIA --rootDir src`. Después recupera el manifiesto con `git checkout src/appsscript.json`.
4. Copia `Personal.ejemplo.txt` como `src/Personal.js` y pon tus datos.
5. Publica con `npx clasp push` y `npx clasp create-deployment`.

La hoja necesita una pestaña `Hoja 1` con las categorías en las filas que indica `FILAS_GASTO` (`src/Logica.js`) y enero a diciembre de 2027 en las columnas E a P, y una pestaña `EUROS` con el tipo de cambio en `B36`. Si no coincide, la app no escribe ninguna fórmula.

## Desarrollo

- `npm test`: todos los tests.
- `node tests/servidor-local.js`: abre la app en `http://localhost:8123` con un simulador de Google y sin datos reales.

`samples/`, los CSV, los PDF, los tokens, `.clasp.json` y `src/Personal.js` no se suben al repositorio.
