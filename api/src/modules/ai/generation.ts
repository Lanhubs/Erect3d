export function planGeneration(model: string, pass: string) {
  const isGemini = /gemini/i.test(model)
  return {
    ...(isGemini ? {} : { temperature: 0 }),
    maxOutputTokens: isGemini ? 65536 : pass === 'validated-model-repair' ? 16000 : 24000,
  }
}
