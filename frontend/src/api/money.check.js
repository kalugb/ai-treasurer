// run: bun src/api/money.check.js
import assert from 'node:assert/strict'
import { formatMoney, setCurrency, currencySymbol } from './money.js'

assert.equal(formatMoney(1234.5), 'RM1,234.50') // default
assert.equal(formatMoney(-5), '-RM5.00') // sign before the symbol
assert.equal(formatMoney(null), 'RM0.00')
setCurrency('USD'); assert.equal(formatMoney(1234.5), '$1,234.50')
setCurrency('CAD'); assert.equal(currencySymbol(), 'CA$')
setCurrency('GBP'); assert.equal(formatMoney(-2), '-\u00a32.00')
setCurrency('???'); assert.equal(currencySymbol(), 'RM') // unknown falls back
setCurrency(undefined); assert.equal(formatMoney(1), 'RM1.00')
console.log('money check OK')