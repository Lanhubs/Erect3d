import sharp from 'sharp'

export const toImageDataUrl = async (bytes: Uint8Array, mime: string): Promise<string> => {
  if (mime.startsWith('image/')) {
    try {
      const img = sharp(bytes)
      const meta = await img.metadata()
      const maxDim = Math.max(meta.width || 0, meta.height || 0)
      if (mime !== 'image/png' || maxDim > 1000) {
        const pipeline = maxDim > 1000
          ? img.resize(1000, 1000, { fit: 'inside', withoutEnlargement: true })
            : img.resize(maxDim * 2, maxDim * 2, { fit: 'inside', withoutEnlargement: true })
        const png = await pipeline.png().toBuffer()
        return `data:image/png;base64,${png.toString('base64')}`
      }
    } catch {
      // Fall back to original bytes
    }
  }
  return `data:${mime};base64,${Buffer.from(bytes).toString('base64')}`
}

export const usageOf = (metadata?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number }) =>
  metadata
    ? {
        promptTokens: metadata.prompt_tokens,
        outputTokens: metadata.completion_tokens,
        totalTokens: metadata.total_tokens,
      }
    : undefined
