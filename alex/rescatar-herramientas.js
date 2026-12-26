// Nodo Code "Rescatar herramientas" de ALEX (n8n). Fuente de verdad: este archivo.
// Cuando Alex ESCRIBE sus herramientas en vez de ejecutarlas, saca los datos de ese texto para
// que el flujo "ALEX - Rescate de avisos" las ejecute. Sin texto interno no devuelve nada.
// rescatar es pura (se prueba con rescatar-herramientas.test.mjs).

function rescatar(interno, hoy, horaAhora) {
  const txt = String(interno || '').replace(/<br\s*\/?>/gi, '\n');
  const MARCA = /[*_`(\[ \t-]*\b(CRM(?:[ _]?Chatwoot)?|Confirmador[ _]de[ _]citas|Nota[ _]privada|Avisar[ _]vendedor)\b[ \t]*(?=[:({=])/gi;
  const marcas = [...txt.matchAll(MARCA)];
  const bloques = {};
  marcas.forEach((m, i) => {
    const n = m[1].toLowerCase();
    const k = n.startsWith('crm') ? 'crm' : n.startsWith('conf') ? 'confirmador' : n.startsWith('nota') ? 'nota' : 'aviso';
    const fin = i + 1 < marcas.length ? marcas[i + 1].index : txt.length;
    if (!bloques[k]) bloques[k] = txt.slice(m.index + m[0].length, fin);
  });

  const quitar = (s) => {
    const v = String(s || '').trim().replace(/^[\s:=({"'*]+/, '').replace(/[\s,;)}"'*]+$/, '').trim();
    return v.lastIndexOf('(') > v.lastIndexOf(')') ? v + ')' : v;
  };
  const campos = (bloque, claves) => {
    const r = {};
    const re = new RegExp('(^|[\\s,;{(*"\'])(' + claves.join('|') + ')["\']?[ \\t]*[:=]', 'gi');
    const hits = [...String(bloque || '').matchAll(re)];
    hits.forEach((h, i) => {
      const k = h[2].toLowerCase();
      const fin = i + 1 < hits.length ? hits[i + 1].index : bloque.length;
      if (!(k in r)) r[k] = quitar(bloque.slice(h.index + h[0].length, fin));
    });
    return r;
  };

  const CRM = ['etapa', 'compra', 'perfil', 'flex', 'temperatura', 'alertas', 'nombre_completo', 'descripcion',
    'moto_interes', 'municipio', 'ingresos', 'antiguedad_laboral', 'enganche', 'pago_cotizado', 'documentos',
    'proximo_paso', 'notas', 'requisitos', 'motivos', 'alternativa'];
  let crm = campos(bloques.crm, CRM);
  if (!marcas.length) {
    // Lista suelta sin nombre de herramienta: "*Moto: X", "*Etapa: cotizado", "*Proximo paso: ..."
    const alias = { 'proximo paso': 'proximo_paso', 'próximo paso': 'proximo_paso', moto: 'moto_interes', nombre: 'nombre_completo' };
    const suelto = campos(txt, [...CRM, ...Object.keys(alias)]);
    if (suelto.etapa) for (const [k, v] of Object.entries(suelto)) crm[alias[k] || k] = v;
  }
  if (!Object.values(crm).some(Boolean)) crm = null;

  const confirmador = quitar(bloques.confirmador) || null;
  let nota = quitar(bloques.nota) || null;
  if (nota && !nota.includes('RESUMEN DEL CLIENTE')) nota = 'RESUMEN DEL CLIENTE\n' + nota;

  const TIPOS = ['tramite', 'no_cumple', 'cita', 'urgente'];
  const a = campos(bloques.aviso, ['tipo', 'motivo', 'fecha', 'hora', 'moto']);
  let tipo = TIPOS.find((t) => String(a.tipo || '').toLowerCase().replace(/\s+/g, '_').startsWith(t)) || '';
  let motivo = a.motivo || '';
  if (!tipo && confirmador) {
    tipo = /solicitud de cita/i.test(confirmador) ? 'cita' : /tr[aá]mite digital/i.test(confirmador) ? 'tramite' : '';
  }
  if (!tipo && crm && /requiere_accion/i.test(crm.alertas || '')) {
    tipo = 'urgente';
    motivo = motivo || crm.descripcion || crm.proximo_paso || '';
  }
  if (!tipo && bloques.aviso !== undefined) tipo = 'urgente';

  let aviso = null;
  if (tipo) {
    let fecha = '';
    let hora = '';
    if (tipo === 'cita') {
      // Aqui nadie puede repreguntar: si la fecha u hora no sirven, el aviso sale igual sin ellas.
      const f = String(a.fecha || '');
      const h = String(a.hora || '');
      const fOk = /^\d{4}-\d{2}-\d{2}$/.test(f) && !isNaN(Date.parse(f)) && f >= hoy;
      const hOk = !h || (/^([01]\d|2[0-3]):[0-5]\d$/.test(h) && (f > hoy || h > horaAhora));
      if (fOk && hOk) { fecha = f; hora = h; } else if (f || h) motivo = [motivo, 'Cita pedida: ' + [f, h].filter(Boolean).join(' ')].filter(Boolean).join('. ');
    }
    aviso = { tipo, motivo, fecha, hora, moto: a.moto || (crm && crm.moto_interes) || '' };
  }
  return { crm, confirmador, nota, aviso };
}

// --- n8n ---
const r = $('Limpiar respuesta').first().json;
if (!r.interno) return [];
const ahora = DateTime.now().setZone('America/Monterrey');
return [{ json: {
  conversation_id: $('Entrada Agente').first().json.conversation_id,
  asesor: $('Asignar Asesor').first().json.asesor_nombre,
  original: String($('Alex - Asesor de Ventas Dinamo2').first().json.output || ''),
  limpio: r.output,
  plan: JSON.stringify(rescatar(r.interno, ahora.toFormat('yyyy-MM-dd'), ahora.toFormat('HH:mm'))),
} }];
