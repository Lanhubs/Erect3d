export function planGeneration(model: string, pass: string) {
  const isGemini = /gemini/i.test(model)
  const isQwenMax = /qwen3\.8-max/.test(model)
  return {
    ...(isGemini || isQwenMax ? {} : { temperature: 0 }),
    maxOutputTokens: isGemini
      ? 65536
      : isQwenMax
        ? 32768
        : pass === 'validated-model-repair'
          ? 16000
          : 24000,
  }
}
