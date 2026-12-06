const G = 'https://generativelanguage.googleapis.com/v1beta/models/';
const modeloGemini = m => {
  m = String(m || '');
  if (/^gemini/.test(m)) return m;
  if (/mini|nano/.test(m)) return 'gemini-3.5-flash-lite';
  if (/^(gpt-5|gpt-4\.1|gpt-4o|o\d)/.test(m)) return 'gemini-3.6-flash';
  return 'gemini-3.5-flash-lite';
};
const __s = v => v == null ? '' : (typeof v === 'string' ? v : JSON.stringify(v));

// Traduce un pedido de OpenAI (Chat Completions o Responses) a generateContent de Gemini.
async function imagenAParte(url, detalle, helpers) {
  url = String(url || '');
  const res = detalle === 'high' ? 'MEDIA_RESOLUTION_HIGH' : 'MEDIA_RESOLUTION_LOW';
  const m = /^data:([^;,]+);base64,(.*)$/s.exec(url);
  if (m) return { inlineData: { mimeType: m[1], data: m[2] }, mediaResolution: { level: res } };
  try {
    const r = await helpers.httpRequest({ method: 'GET', url, encoding: 'arraybuffer', json: false, returnFullResponse: true, timeout: 20000 });
    const tipo = String((r.headers || {})['content-type'] || 'image/jpeg').split(';')[0];
    if (!/^image\//.test(tipo)) return { text: '(no se pudo ver la imagen ' + url + ')' };
    return { inlineData: { mimeType: tipo, data: Buffer.from(r.body).toString('base64') }, mediaResolution: { level: res } };
  } catch (e) {
    return { text: '(no se pudo bajar la imagen ' + url + ')' };
  }
}
async function partes(c, helpers) {
  if (c == null) return [];
  if (typeof c === 'string') return [{ text: c }];
  if (!Array.isArray(c)) c = [c];
  const out = [];
  for (const p of c) {
    if (typeof p === 'string') out.push({ text: p });
    else if (p.type === 'text' || p.type === 'input_text' || p.type === 'output_text') out.push({ text: String(p.text || '') });
    else if (p.type === 'image_url' || p.type === 'input_image') {
      const u = typeof p.image_url === 'string' ? p.image_url : (p.image_url || {}).url;
      out.push(await imagenAParte(u, p.detail || (p.image_url || {}).detail, helpers));
    } else out.push({ text: JSON.stringify(p) });
  }
  return out.filter(x => !(x.text !== undefined && x.text === ''));
}
async function aGemini(o, helpers) {
  const sistema = [];
  if (o.instructions) sistema.push(String(o.instructions));
  const contents = [];
  const mensajes = o.messages || (typeof o.input === 'string' ? [{ role: 'user', content: o.input }] : (o.input || []));
  for (const m of mensajes) {
    const rol = m.role || 'user';
    if (rol === 'system' || rol === 'developer') { sistema.push(typeof m.content === 'string' ? m.content : (await partes(m.content, helpers)).map(x => x.text || '').join('\n')); continue; }
    const ps = await partes(m.content, helpers);
    if (!ps.length) continue;
    contents.push({ role: rol === 'assistant' ? 'model' : 'user', parts: ps });
  }
  if (!contents.length) contents.push({ role: 'user', parts: [{ text: '.' }] });
  const gc = {};
  const max = o.max_output_tokens || o.max_completion_tokens || o.max_tokens;
  if (max) gc.maxOutputTokens = Math.min(Number(max), 65536);
  if (o.temperature != null) gc.temperature = o.temperature;
  const formato = (o.text && o.text.format) || o.response_format;
  if (formato && formato.type === 'json_schema') {
    gc.responseMimeType = 'application/json';
    gc.responseJsonSchema = (formato.json_schema && formato.json_schema.schema) || formato.schema;
  } else if (formato && formato.type === 'json_object') gc.responseMimeType = 'application/json';
  const esfuerzo = (o.reasoning || {}).effort || o.reasoning_effort;
  const nivel = { minimal: 'minimal', none: 'minimal', low: 'low', medium: 'medium', high: 'high', xhigh: 'high' }[esfuerzo] || 'low';
  gc.thinkingConfig = { thinkingLevel: nivel };
  const cuerpo = { contents, generationConfig: gc };
  if (sistema.length) cuerpo.systemInstruction = { parts: [{ text: sistema.join('\n\n') }] };
  if ((o.tools || []).some(t => t && (t.type === 'web_search' || t.type === 'web_search_preview'))) cuerpo.tools = [{ google_search: {} }];
  const modelo = modeloGemini(o.model);
  return { url: G + modelo + ':generateContent', cuerpo, modelo, modelo_openai: o.model || null };
}

