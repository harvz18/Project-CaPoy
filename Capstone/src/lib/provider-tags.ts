type Fact = { label: string; value: string }
const tagLabels = new Set(['Attire type', 'Service options', 'Intended for', 'Services offered', 'Catering types', 'Cuisine', 'Venue type', 'Wedding themes', 'Specializations', 'Coordination services', 'Service types', 'Service type', 'Lighting types'])

// Only use category and provider-entered category facts, never inferred claims.
export const providerTagsFromFacts = (category: string, facts: readonly Fact[]): string[] => {
  const values = [category, ...facts.filter((fact) => tagLabels.has(fact.label)).flatMap((fact) => fact.value.split(','))]
  const seen = new Set<string>()
  return values.map((value) => value.trim()).filter((value) => {
    const key = value.toLowerCase()
    if (!key || seen.has(key)) return false
    seen.add(key)
    return true
  })
}
