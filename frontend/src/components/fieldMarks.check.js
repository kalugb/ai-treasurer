// Run from frontend/:  bun src/components/fieldMarks.check.js
import assert from 'node:assert/strict'
import { renderToStaticMarkup } from 'react-dom/server'
import { fieldRequired, fieldOptional, fieldRecommended } from './fieldMarks.jsx'

const html = (node) => renderToStaticMarkup(node)

assert.match(html(fieldRequired), /Required/)
assert.match(html(fieldRequired), /text-red-600/)
assert.match(html(fieldRequired), /font-bold/)
assert.match(html(fieldOptional), /\(optional\)/)
assert.match(html(fieldOptional), /text-muted/)
assert.match(html(fieldOptional), /font-normal/)
assert.match(html(fieldRecommended), /Optional but recommended/)
assert.match(html(fieldRecommended), /text-blue/)
// each mark is its own, so they are never confused
assert.doesNotMatch(html(fieldOptional), /Required/)
assert.doesNotMatch(html(fieldRequired), /optional/i)

console.log('field marks checks passed')
