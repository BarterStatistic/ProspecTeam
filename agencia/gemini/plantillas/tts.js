// Pedido de voz de OpenAI (model, voice, input, instructions) -> Gemini TTS.
const o = typeof original === 'string' ? JSON.parse(original) : original;
const texto = String(o.input || '').trim();
const estilo = String(o.instructions || 'Tono tranquilo y cálido.').trim();
const modelo = 'gemini-3.8-flash-lite-tts';
return { json: { url: G + modelo + ':generateContent', modelo, cuerpo: {
  contents: [{ role: 'user', parts: [{ text: 'Lee en voz alta el texto que va después de "Texto:", tal cual, sin agregar ni quitar nada. Forma de hablar: ' + estilo + '\n\nTexto:\n' + (texto || '.') }] }],
  generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Sulafat' } } } }
} } };
