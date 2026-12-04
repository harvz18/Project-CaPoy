export const normalizeCategoryName = (value: string) => value.trim().replace(/\s+/g, ' ')

export const validateCategoryInput = (name: string, description: string): string => {
  const normalized = normalizeCategoryName(name)
  if (!normalized) return 'Enter a category name.'
  if (normalized.length > 80) return 'Category name must be at most 80 characters.'
  if (description.trim().length > 500) return 'Description must be at most 500 characters.'
  return ''
}

export const categoryCreationError = (error: { code?: string; message?: string }): string => {
  if (error.code === '23505') return 'A category with this name already exists.'
  if (error.code === '42501') return 'You do not have permission to add categories.'
  return error.message || 'Unable to add the category. Please try again.'
}
