export function planGeneration(model: string, pass: string) {
  const isQwenMax = /qwen3\.8-max/.test(model)
  return {
    ...(isQwenMax ? {} : { temperature: 0 }),
    maxOutputTokens: isQwenMax ? 32768 : pass === 'validated-model-repair' ? 16000 : 24000,
    extra_body: {
      enable_thinking: true,
    },
  }
}
