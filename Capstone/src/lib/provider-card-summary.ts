type CardService = {
  tags: readonly string[]
  packages?: ReadonlyArray<{ name: string; inclusions: readonly string[] }>
}

export const providerCardSummary = (service: CardService) => {
  const tags = service.tags.map((value) => value.trim()).filter(Boolean).slice(0, 2)
  const item = service.packages?.find((value) => value.name.trim())
  const inclusion = item?.inclusions.find((value) => value.trim())
  return {
    tags,
    packageText: item ? `${item.name}${inclusion ? ` · ${inclusion}` : ''}` : '',
  }
}
