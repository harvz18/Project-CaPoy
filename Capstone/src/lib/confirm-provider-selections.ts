type SelectionSnapshot = {
  assignedCoordinator?: { id: string }
  selectedServices: Array<{ id: string }>
}

export const confirmProviderSelections = async <T extends SelectionSnapshot>(options: {
  coordinatorId?: string
  expectedIds: string[][]
  loadSnapshot: () => Promise<T>
  pendingSaves: Promise<boolean>[]
}): Promise<T> => {
  const results = await Promise.all(options.pendingSaves)
  if (results.some((saved) => !saved)) {
    throw new Error('A service could not be saved. Review your selections and try again.')
  }

  const snapshot = await options.loadSnapshot()
  const savedIds = new Set(snapshot.selectedServices.map((service) => service.id))
  if (options.expectedIds.some((ids) => !ids.some((id) => savedIds.has(id)))) {
    throw new Error('Some selected services could not be verified. Review your selections and try again.')
  }
  if (options.coordinatorId && snapshot.assignedCoordinator?.id !== options.coordinatorId) {
    throw new Error('The selected coordinator could not be verified. Review your selection and try again.')
  }
  return snapshot
}
