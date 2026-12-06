# Agencia en Gemini (migración desde OpenAI)

Desde el 5 de diciembre de 2026 los flujos de IA de la agencia en n8n (instancia
`chatwoot-n8n.zlpr6t.easypanel.host`) usan Gemini en vez de OpenAI, por costo y velocidad.
Este folder guarda el registro y el script para repetirlo. El script original se perdió con
el contenedor donde se hizo; este se reconstruyó el 6 de diciembre a partir de los flujos en
producción, y las plantillas de `plantillas/` son copia literal de esos nodos.

## Estado (revisado en n8n el 2026-12-06)

| Flujo | Id | Qué usa ahora |
|---|---|---|
| Asistente ProspecTeam (Bartersito) | `k6X91vXZqLguv4Cg` | Agente: 3.5 Flash-Lite · notas de voz: 3.5 Flash-Lite · voz: 3.8 Flash-Lite TTS (WAV, Sulafat) |
| Meta Ads - Analista Dinamo | `x5XTPihMguATNnSW` | Análisis + nota de voz |
| Supervisor de Alex | `DuiBFvH47R77Zutd` | 3.6 Flash (antes gpt-5.4) |
| Control de vendedores | `9FpNiFSbxnxfIGKl` | Guion + nota de voz |
| Bartersito - Resumen de la mañana | `87TNx2p3iYdns09o` | Redacción + nota de voz |
| Investigador de formatos | `veSnrZlQj4KuHHEe` | Análisis + transcripción de reels |
| Creativo | `iymg60rlkvaB2mFi` | Tanda + corrección |
| Creativo - Preguntas de clientes | `kgyd4fI7ZnNCf3up` | Resumen semanal |
| Asistente - Campañas de contenido | `hc0uHttIMqRhIDCw` | Propuestas de temporada |
| Pagina - Comentarios | `hWW9m0zvrSGKGYNZ` | Clasificar y responder |
| ALEX 3.2 - Seguimiento a clientes | `5Dky1THBkaxM8sXa` | Nodo de chat 3.5 Flash-Lite |
| Aprendizaje - Analizar | `z7z2slqgQRC8wMV2` | Análisis + búsqueda con Google |
| Aprendizaje - Guardar lección | `RaXztyDUiqgtSYlU` | Revisión contra reglas |
| Aprendizaje - Corrección | `3iNqzofSBW6dQxZc` | Sacar lecciones |
| **ALEX 3.2** (WhatsApp) | `hRswhOzLQtfHJo2W` | Notas de voz y modelo de respaldo: 3.5 Flash-Lite. Publicado el **6 de dic.** (el 5 solo se había probado en una copia). Los embeddings del manual siguen en OpenAI a propósito. |

Mapa de modelos (igual en el script y en `traductor.js`): `gpt-5*`, `gpt-4o`, `gpt-4.1`, `o*` → `gemini-3.6-flash`;
`*-mini` y `*-nano` → `gemini-3.5-flash-lite`; voz → `gemini-3.8-flash-lite-tts`.

Medido en la sesión del 5 de diciembre: Bartersito pasó de 7.9 s a 2.3–3.2 s por respuesta, unos
US$0.013 por mensaje, y las corridas de los flujos costaron US$0.0003–0.08 cada una. Los precios
de Gemini están en la tabla de costos de la base (`agencia_registrar_costo`).

## Cómo quedó cada llamada

Una llamada HTTP a OpenAI `X` se cambió por tres nodos:

1. **X (a Gemini)**: el mismo pedido de OpenAI (Responses o Chat Completions) se traduce a
   `generateContent`: instrucciones → `systemInstruction`, `json_schema` → `responseJsonSchema`,
   `reasoning.effort` → `thinkingLevel`, imágenes por URL → `inlineData`, `web_search` → `google_search`.
2. **X (Gemini)**: POST con la credencial *Google Gemini(PaLM) Api account*.
3. **X**: la respuesta se regresa con la forma de OpenAI (`output`, `choices`, `usage`, `model`), así
   que los nodos siguientes y *Registrar costo* no cambiaron.

La voz usa el mismo patrón: el pedido de `audio/speech` se manda a Gemini TTS y el PCM que regresa
se convierte en WAV para Telegram.

## Script

```bash
python3 agencia/gemini/migrar_a_gemini.py flujo-exportado.json -o flujo-gemini.json
N8N_URL=https://chatwoot-n8n.zlpr6t.easypanel.host N8N_API_KEY=... \
  python3 agencia/gemini/migrar_a_gemini.py --id <id> --aplicar   # luego publícalo en n8n
python3 -m unittest agencia/gemini/test_migrar_a_gemini.py           # pruebas
```

Es idempotente: si `X (a Gemini)` ya existe, salta el nodo. Lo que no sabe migrar (un cuerpo que
no es `={{ expr }}`, otros nodos de OpenAI) sale como `REVISAR A MANO`. Corrido contra los flujos de
producción, no cambia nada en los ya migrados y en la copia vieja de ALEX 3.2 propone justo los dos
cambios que se publicaron.

## Pendiente

- Borrar o archivar el flujo `TEMP prueba ALEX Gemini (borrar)` (`UfJ2uYJz7xyrlpI6`, inactivo).
- Desplegar la Edge Function `marga-bartersito` (Marga, PR #32) para que las tablas aparezcan en la
  conversación por voz.
