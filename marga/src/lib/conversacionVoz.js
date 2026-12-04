// Reglas del modo conversación por voz con Marga (manos libres): escuchar → pensar → hablar →
// escuchar otra vez, sin tocar botones. Lógica pura para poder probarla; el componente
// ConversacionVoz.jsx la conecta con el micrófono y la voz del navegador (lib/voz.js).
//
// Estados: escuchando · pensando · hablando · en_pausa (dejó de oír o se cortó; se reanuda tocando
// el orbe) · terminada (se despidió o salió).

/** Tras cuántas escuchas seguidas sin oír nada se pausa (para no quedarse escuchando la oficina). */
export const SILENCIOS_PARA_PAUSAR = 2;

/** Marca que le dice a n8n que conteste corto y hablado ("[Marga voz]"); se quita antes de mostrar. */
export const MARCA_VOZ = ' [voz]';
export const conMarcaVoz = (texto) => `${String(texto ?? '').trim()}${MARCA_VOZ}`;

const DESPEDIDA = /(^|\s)(eso es todo|es todo|ya es todo|ya estuvo|adi[oó]s|hasta luego|hasta mañana|nos vemos|bye|terminamos|termina(r)? (la )?(conversaci[oó]n|pl[aá]tica)|ya no (necesito|ocupo) nada|deja de escuchar)$/;

/** ¿Lo que dijo es una despedida? Solo si lo dice al final (sin contar "gracias" ni "Marga"). */
export function esDespedida(texto) {
  const t = String(texto ?? '')
    .toLowerCase()
    .replace(/[.,;:!¡¿?]/g, ' ')
    .replace(/(^|\s)(gracias|muchas|marga)(?=\s|$)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return DESPEDIDA.test(t);
}

export const ESTADO_INICIAL = { estado: 'escuchando', silencios: 0 };

/**
 * Siguiente estado. Eventos: `oido` (con texto), `silencio`, `respuesta`, `fin_habla`, `error`,
 * `tocar` (tocar el orbe), `pausar`, `salir`.
 */
export function siguiente(actual, evento) {
  const { estado, silencios } = actual;
  switch (evento.tipo) {
    case 'oido':
      if (!String(evento.texto ?? '').trim()) return siguiente(actual, { tipo: 'silencio' });
      return { estado: 'pensando', silencios: 0 };
    case 'silencio':
      return silencios + 1 >= SILENCIOS_PARA_PAUSAR
        ? { estado: 'en_pausa', silencios: 0 }
        : { estado: 'escuchando', silencios: silencios + 1 };
    case 'respuesta':
      return { estado: 'hablando', silencios: 0 };
    case 'fin_habla':
      return evento.despedida ? { estado: 'terminada', silencios: 0 } : { estado: 'escuchando', silencios: 0 };
    case 'error':
    case 'pausar':
      return { estado: 'en_pausa', silencios: 0 };
    case 'tocar':
      // Tocar mientras habla la interrumpe y te escucha; en pausa reanuda; escuchando manda ya.
      if (estado === 'hablando' || estado === 'en_pausa' || estado === 'terminada') return { estado: 'escuchando', silencios: 0 };
      return actual;
    case 'salir':
      return { estado: 'terminada', silencios: 0 };
    default:
      return actual;
  }
}

/** Texto corto bajo el orbe para cada estado. */
export const LEYENDA = {
  escuchando: 'Te escucho…',
  pensando: 'Pensando…',
  hablando: 'Marga está hablando · toca para interrumpir',
  en_pausa: 'En pausa · toca el círculo para seguir',
  terminada: 'Conversación terminada · toca para volver a platicar',
};
