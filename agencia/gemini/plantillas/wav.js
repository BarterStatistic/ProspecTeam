// Audio de Gemini -> archivo WAV en el binario "data" (lo manda Telegram).
const r = $json || {};
const parte = ((((r.candidates || [])[0] || {}).content || {}).parts || []).find(p => p.inlineData && p.inlineData.data);
if (!parte) return { json: { error: r.error || { message: 'Gemini no devolvió audio' }, model: r.modelVersion || '' } };
let audio = Buffer.from(parte.inlineData.data, 'base64');
const tipo = String(parte.inlineData.mimeType || '');
if (audio.slice(0, 4).toString('latin1') !== 'RIFF') {
  // PCM crudo de 16 bits, mono: se le pone la cabecera WAV
  const tasa = Number((tipo.match(/rate=(\d+)/) || [])[1]) || 24000;
  const h = Buffer.alloc(44);
  h.write('RIFF', 0, 'latin1'); h.writeUInt32LE(36 + audio.length, 4); h.write('WAVE', 8, 'latin1');
  h.write('fmt ', 12, 'latin1'); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(tasa, 24); h.writeUInt32LE(tasa * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36, 'latin1'); h.writeUInt32LE(audio.length, 40);
  audio = Buffer.concat([h, audio]);
}
const u = r.usageMetadata || {};
const bin = await this.helpers.prepareBinaryData(audio, 'nota-de-voz.wav', 'audio/wav');
return { json: { ok: true, model: r.modelVersion || 'gemini-3.8-flash-lite-tts', bytes: audio.length,
  usage: { input_tokens: Number(u.promptTokenCount || 0), output_tokens: Number(u.candidatesTokenCount || 0) } }, binary: { data: bin } };
