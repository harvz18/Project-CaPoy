import assert from 'node:assert/strict'
import test from 'node:test'
import { categoryCreationError, normalizeCategoryName, validateCategoryInput } from '../../web/lib/category-creation.ts'

test('category names require visible text and normalize whitespace', () => {
  assert.equal(normalizeCategoryName('  Event \t Lighting  '), 'Event Lighting')
  assert.equal(validateCategoryInput('  \t ', ''), 'Enter a category name.')
  assert.equal(validateCategoryInput(' Photography ', 'Optional description'), '')
  assert.match(validateCategoryInput('x'.repeat(81), ''), /80 characters/)
  assert.match(validateCategoryInput('Photo', 'x'.repeat(501)), /500 characters/)
})

test('duplicate and permission errors are clearly explained', () => {
  assert.equal(categoryCreationError({ code: '23505' }), 'A category with this name already exists.')
  assert.equal(categoryCreationError({ code: '42501' }), 'You do not have permission to add categories.')
  assert.match(categoryCreationError({}), /try again/i)
})
