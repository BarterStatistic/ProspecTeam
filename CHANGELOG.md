# Changelog — ProspecTeam Dashboard

Todas las versiones notables de este proyecto se documentan aquí.  
Formato: `vMAJOR.MINOR.PATCH — Descripción breve`

---

## [Marga: conversación fluida con Bartersito] — 2026-12-04 / 2026-12-06

- Modo conversación (PR #32): Bartersito contesta en Marga con tablas (CSV), cifras, imágenes, resúmenes, entregables y decisiones con botones, en un panel ampliable.
- Conversación por voz manos libres con el orbe animado: se corta sola al callarte, contesta en voz alta y vuelve a escuchar. La IA se llama Marga en la interfaz (por dentro sigue siendo Bartersito).
- Voz con paciencia (PR #34): espera 2.5 s de silencio (el doble si la frase quedó colgando), selector Rápido / Normal / Con calma, y en tablet y celular el dictado se reanuda solo.
- Gráficas de todo tipo (PR #35): 14 formas (barras, líneas, área, pastel, anillo, embudo, dispersión, histograma, caja, medidores…), animadas, con ventana grande para cambiar de forma y descargar PNG o CSV.
- Publicado en Firebase Hosting el 2026-12-06 (`index-kag6TzbW.js`; anterior `index-BPO96LHS.js`). 505 pruebas pasan. Falta desplegar la Edge Function `marga-bartersito` (desde `marga/`, con la CLI de Supabase).

---

## [Agencia en Gemini] — 2026-12-05 / 2026-12-06

- Bartersito y 13 flujos de la agencia en n8n pasan de OpenAI a Gemini (texto, notas de voz y voz en WAV); las respuestas de Bartersito bajan de 7.9 s a unos 3 s.
- ALEX 3.2: notas de voz y modelo de respaldo a Gemini (publicado el 6 de diciembre). La búsqueda en el manual sigue con embeddings de OpenAI.
- Registro, plantillas y script idempotente para repetirlo: `agencia/gemini/`.

---

## [Marga 2.5 + Alex 3.2] — 2026-11-03

### Clientes de Alex en Prospectos

- Alex sube cada cliente que le escribe como tarjeta a Prospectos de Marga y la mueve de columna según su etapa; "Proceso comenzado" lo sigue moviendo un vendedor.
- Las tarjetas del bot se asignan al vendedor del turno (lunes–viernes Alejandro 9–16 y Emmanuel 16–22; sábado Emmanuel; domingo Alejandro; fuera de horario 50/50) y muestran "Le toca: …", la foto del bot, el resumen de Alex y chips de características (solo lectura, solo en Prospectos).
- Caducidad: las tarjetas del bot sin modificar en 7 días se eliminan solas (`pg_cron`, 03:00 hora de Saltillo).
- Indicadores de temperatura y chat en la cabecera de la tarjeta, resumen y datos del cliente, simbología arriba de Prospectos y, en Procesos, foto del vendedor encargado en lugar de la de Alex. Publicado en Firebase Hosting el 2026-11-03.
- Corrección en "Asignar Asesor": los turnos del sábado y el domingo estaban invertidos.
- Archivos: `marga/supabase/alex_prospectos.sql`, `marga/n8n/asignar-asesor.mjs`, `marga/src/lib/alex.js`.

---

## [v1.0.0] — 2026-06-01

### Lanzamiento inicial

**Admin app (Dashboard SPA)**
- Dashboard principal con KPIs y gráficas generales
- Vista de Guardias: calendario semanal de turnos descargable como PNG
- Vista de Métricas: desempeño por vendedor (tasa de conversión)
- Vista de Comisiones: cálculo y edición de comisiones por venta
- Vista de Pagos: estatus de pagos por vendedor/promotor
- Vista Financiero: análisis de gastos y flujo de caja
- Vista de Retros: retroalimentación libre por vendedor
- Persistencia de datos vía `localStorage` (clave `prospectteam_dashboard_v1`)
- Esquema de base de datos en XML y SQL (para migración futura)

**Cotizador PT**
- Herramienta de cotización de motocicletas
- Configurado para deploy en Netlify

---

<!-- Agrega nuevas versiones arriba de esta línea -->
