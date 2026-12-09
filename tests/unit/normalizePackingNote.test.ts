import { test } from 'node:test'
import assert from 'node:assert'
import { normalizePackingNote } from '../../src/features/packing/normalizePackingNote.ts'

test('trims surrounding whitespace', () => {
  assert.equal(normalizePackingNote('  Pack in carry-on  '), 'Pack in carry-on')
})

test('an empty string normalizes to null', () => {
  assert.equal(normalizePackingNote(''), null)
})

test('a whitespace-only string normalizes to null', () => {
  assert.equal(normalizePackingNote('   '), null)
})

test('a non-empty trimmed value passes through unchanged', () => {
  assert.equal(normalizePackingNote('Fragile'), 'Fragile')
})
