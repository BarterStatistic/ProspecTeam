// Nodo Code "Decidir" del flujo "ALEX - Rescate de avisos" (n8n). Fuente de verdad: este archivo.
// Quita del plan lo que Alex si ejecuto en ese turno y el tramite que ya se aviso en las ultimas 24 h.

function decidir(plan, ejecutadas, mensajes, ahoraS) {
  const hecho = (n) => (ejecutadas || []).includes(n);
  const p = { ...plan };
  if (hecho('CRM_Chatwoot')) p.crm = null;
  if (hecho('Nota_privada')) p.nota = null;
  if (hecho('Confirmador_de_citas')) p.confirmador = null;
  if (hecho('Avisar_vendedor')) p.aviso = null;
  // Los urgentes repetidos (2 h) los filtra el propio flujo de aviso.
  if (p.aviso && ['tramite', 'no_cumple'].includes(p.aviso.tipo)) {
    const marca = `Aviso enviado al vendedor por Telegram (${p.aviso.tipo})`;
    const repetido = (mensajes || []).some((m) => m.private && String(m.content || '').includes(marca)
      && ahoraS - Number(m.created_at || 0) < 86400);
    if (repetido) { p.aviso = null; p.nota = null; p.confirmador = null; }
  }
  return p;
}

// --- n8n ---
const mem = $('Limpiar memoria').first().json || {};
const mensajes = $input.all().flatMap((i) => (i.json && Array.isArray(i.json.payload) ? i.json.payload : []));
return [{ json: decidir(JSON.parse($('Entrada rescate').first().json.plan), mem.ejecutadas, mensajes, Date.now() / 1000) }];
