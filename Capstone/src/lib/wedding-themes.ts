export const WEDDING_THEME_TAGS = [
  'Minimalist',
  'Rustic',
  'Garden',
  'Classic',
  'Modern',
  'Beach',
  'Glam',
] as const

export type WeddingThemeTag = typeof WEDDING_THEME_TAGS[number]

const tagByNormalizedValue = new Map(
  WEDDING_THEME_TAGS.map((tag) => [tag.toLowerCase(), tag]),
)

export const normalizeWeddingThemeTags = (value: unknown): WeddingThemeTag[] => {
  if (!Array.isArray(value)) return []
  const seen = new Set<WeddingThemeTag>()
  return value.flatMap((item) => {
    const tag = typeof item === 'string' ? tagByNormalizedValue.get(item.trim().toLowerCase()) : undefined
    if (!tag || seen.has(tag)) return []
    seen.add(tag)
    return [tag]
  })
}

/** Clients may choose up to two styles, so a venue needs to share at least one. */
export const venueMatchesWeddingThemes = (
  venueTags: readonly string[] | undefined,
  selectedThemes: readonly string[] | undefined,
) => {
  const selected = normalizeWeddingThemeTags(selectedThemes)
  if (selected.length === 0) return true
  const available = new Set(normalizeWeddingThemeTags(venueTags))
  return selected.some((theme) => available.has(theme))
}
