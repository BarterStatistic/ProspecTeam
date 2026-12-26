// Nodo Code "Limpiar respuesta" de ALEX (n8n). Fuente de verdad: este archivo.
//
// 1. Quita el texto interno que a veces Alex escribe al final en lugar de usar la herramienta
//    ("*CRM Chatwoot: etapa: ...*", "*Nota privada: ...*"). Trae datos internos del cliente.
// 2. Quita el formato que WhatsApp no muestra bien (negritas, titulos).
//
// Devuelve { output, interno }: lo que ve el cliente y lo que se quito (lo usa "Rescatar herramientas").
// limpiar es pura (se prueba con limpiar-respuesta.test.mjs).

function limpiar(t) {
  const HERRAMIENTA = /[*_`(\[\s]*\b(?:CRM[ _]?Chatwoot|Confirmador[ _]de[ _]citas|Nota[ _]privada|Avisar[ _]vendedor)\b\s*[:({=]/i;
  const LINEA_CRM = /^[*_`(\[\s-]*(?:CRM\s*[:{]|(?:guardando|registrando|actualizando)\b.*[)*\]]\s*$)/i;
  const CLAVE_UNICA = /\b(?:proximo_paso|moto_interes|pago_cotizado|antiguedad_laboral|nombre_completo)\b/i;
  const CLAVE = /(?:^|[\s,{*])(etapa|temperatura|perfil|alertas|motivos|alternativa|pr[oó]ximo paso)"?\s*[:=]/gi;
  const interno = (p) => CLAVE_UNICA.test(p)
    || new Set((p.match(CLAVE) || []).map((x) => x.replace(/[^a-zó ]/gi, '').trim().toLowerCase())).size >= 2;

  const s = String(t || '').replace(/<br\s*\/?>/gi, '\n');
  // El texto interno siempre va al final: se corta desde donde empieza.
  const cortes = [];
  const h = s.search(HERRAMIENTA);
  if (h >= 0) cortes.push(h);
  let pos = 0;
  for (const bloque of s.split(/(\n\s*\n)/)) {
    if (interno(bloque)) cortes.push(pos);
    pos += bloque.length;
  }
  pos = 0;
  for (const linea of s.split('\n')) {
    if (LINEA_CRM.test(linea)) cortes.push(pos);
    pos += linea.length + 1;
  }
  const corte = cortes.length ? Math.min(...cortes) : s.length;

  const output = s.slice(0, corte)
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/__(.+?)__/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/`/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    // Si todo era interno, el cliente recibe una frase neutra y no un mensaje vacio.
    || (cortes.length ? 'Gracias, ya tomé nota. ¿Te ayudo con algo más de tu moto?' : '');
  return { output, interno: s.slice(corte).trim() };
}

// --- n8n ---
return $input.all().map((i) => ({ json: { ...i.json, ...limpiar(i.json.output) } }));
