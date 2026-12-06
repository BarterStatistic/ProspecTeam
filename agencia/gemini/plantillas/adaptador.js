const AGREGAR_FUENTES = __FUENTES__;

// Devuelve la respuesta de Gemini con la forma que esperaban los nodos que leían la de OpenAI.
const r = $json || {};
const cand = (r.candidates || [])[0];
if (!cand || !cand.content) {
  const motivo = (r.promptFeedback && r.promptFeedback.blockReason) || (cand && cand.finishReason) || '';
  return { json: { error: r.error || { message: 'Gemini no devolvió texto' + (motivo ? ' (' + motivo + ')' : '') }, status: 'failed', model: r.modelVersion || '' } };
}
let texto = (cand.content.parts || []).filter(p => !p.thought && typeof p.text === 'string').map(p => p.text).join('');
const fuentes = (((cand.groundingMetadata || {}).groundingChunks) || []).map(c => c.web).filter(Boolean).map(w => ({ titulo: w.title || '', url: w.uri || '' }));
if (fuentes.length && AGREGAR_FUENTES && !/^\s*[\[{]/.test(texto)) texto += '\n\nFuentes:\n' + fuentes.map(f => '- ' + f.titulo + ': ' + f.url).join('\n');
const u = r.usageMetadata || {};
const ent = Number(u.promptTokenCount || 0) + Number(u.toolUsePromptTokenCount || 0);
const sal = Number(u.candidatesTokenCount || 0) + Number(u.thoughtsTokenCount || 0);
const corto = cand.finishReason === 'MAX_TOKENS';
return { json: {
  id: r.responseId || null, object: 'response', model: r.modelVersion || '', status: corto ? 'incomplete' : 'completed',
  output_text: texto,
  output: [{ type: 'message', role: 'assistant', status: 'completed', content: [{ type: 'output_text', text: texto, annotations: [] }] }],
  choices: [{ index: 0, finish_reason: corto ? 'length' : 'stop', message: { role: 'assistant', content: texto } }],
  usage: { input_tokens: ent, output_tokens: sal, prompt_tokens: ent, completion_tokens: sal, total_tokens: ent + sal },
  fuentes, proveedor: 'gemini'
} };
