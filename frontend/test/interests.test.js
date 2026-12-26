import test from 'node:test'
import assert from 'node:assert/strict'
import { toggleInterest } from '../src/interests.js'

test('adds a missing interest', () => {
  assert.deepEqual(toggleInterest(['Photography'], 'Books'), ['Photography', 'Books'])
})

test('removes a selected interest', () => {
  assert.deepEqual(toggleInterest(['Photography', 'Books'], 'Photography'), ['Books'])
})
