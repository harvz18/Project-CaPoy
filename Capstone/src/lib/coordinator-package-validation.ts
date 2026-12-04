export interface CoordinatorPackageOption {
  id: string
  name: string
  categoryName: string
  providerName: string
  providerStatus: string
  accountStatus: string
  serviceStatus: string
  isAvailable: boolean
  basePrice: number
  pricingUnit: string
}

export const coordinatorServiceBlockers = (service: CoordinatorPackageOption, includeVerification = true): string[] => {
  const issues: string[] = []
  if (includeVerification && !['active', 'verified'].includes(service.providerStatus)) issues.push(`Provider verification: ${service.providerStatus || 'unknown'}`)
  if (!['active', 'verified'].includes(service.accountStatus)) issues.push(`Provider account: ${service.accountStatus || 'unknown'}`)
  if (service.serviceStatus !== 'active') issues.push(`Service status: ${service.serviceStatus || 'unknown'}`)
  if (!service.isAvailable) issues.push('Service is unavailable')
  if (!Number.isFinite(service.basePrice) || service.basePrice <= 0) issues.push('Provider price is missing')
  return issues
}

export const coordinatorPackageBlockers = (ids: readonly string[], options: readonly CoordinatorPackageOption[], includeVerification = true): string[] => {
  if (!ids.length) return ['Select at least one service.']
  return ids.flatMap((id) => {
    const option = options.find((item) => item.id === id)
    return option ? coordinatorServiceBlockers(option, includeVerification).map((issue) => `${option.name} (${option.providerName}): ${issue}`) : ['A selected service is no longer available. Remove it before saving.']
  })
}
