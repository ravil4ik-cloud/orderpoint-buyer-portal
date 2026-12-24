import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filterItems, formatMoney, scenario, summarize, validateOrder } from '../src/order.js';

const order = JSON.parse(await readFile(new URL('../originals/order.json', import.meta.url)));

test('source order and financial totals', () => {
  assert.equal(validateOrder(order), order);
  assert.deepEqual(summarize(order.items), { count: 10, matched: 9, pending: 1, total: 13178600, percent: 90 });
  assert.equal(order.items[9].unitPriceKopecks, null);
});

test('rejects duplicate IDs, incorrect quantities, prices and metadata', () => {
  const mutations = [
    value => value.items[1].id = value.items[0].id,
    value => value.items[0].quantity = 0,
    value => value.items[0].unitPriceKopecks = -1,
    value => value.items[0].lineTotalKopecks += 1,
    value => value.items[0].unitPriceKopecks = Number.MAX_SAFE_INTEGER + 1,
    value => value.items[9].lineTotalKopecks = 0,
    value => value.totalKopecks = 1,
    value => value.processedCount = 10,
  ];
  for (const mutate of mutations) {
    const invalid = structuredClone(order);
    mutate(invalid);
    assert.throws(() => validateOrder(invalid), Error);
  }
});

test('received scenario retains quantities but has no prices or invoice', () => {
  const received = scenario(order, 'received');
  assert.equal(received.payment, 'not-issued');
  assert.equal(received.processingStep, 0);
  assert.equal(received.invoice, null);
  assert.deepEqual(received.stats, { count: 10, matched: 0, pending: 10, total: null, percent: 0 });
  assert.deepEqual(received.items.map(item => item.quantity), order.items.map(item => item.quantity));
  assert.ok(received.items.every(item => item.unitPriceKopecks === null && item.supplierName === null));
});

test('paying invoice leaves processing and source order unchanged', () => {
  const snapshot = structuredClone(order);
  const original = scenario(order);
  const paid = scenario(order, 'paid');
  assert.equal(original.payment, 'unpaid');
  assert.equal(paid.payment, 'paid');
  assert.equal(paid.processingStep, original.processingStep);
  assert.equal(paid.stats.pending, 1);
  assert.deepEqual(paid.stats, original.stats);
  assert.deepEqual(scenario(order, 'original'), original);
  assert.deepEqual(order, snapshot);
  assert.throws(() => scenario(order, 'invalid'));
});

test('search and filtering leave the order total unchanged', () => {
  assert.equal(filterItems(order.items, ' demo-001 ').length, 1);
  assert.equal(filterItems(order.items, 'sinikon').length, 1);
  assert.equal(filterItems(order.items, '  тройник ', 'pending')[0].id, 10);
  assert.equal(filterItems(order.items, '', 'matched').length, 9);
  assert.equal(filterItems(order.items, 'no results').length, 0);
  assert.equal(scenario(order).stats.total, 13178600);
});

test('empty arrays and unavailable or fractional prices', () => {
  assert.deepEqual(summarize([]), { count: 0, matched: 0, pending: 0, total: null, percent: 0 });
  assert.equal(formatMoney(null), 'Уточняется');
  assert.equal(formatMoney(13178600).replace(/\s/g, ' '), '131 786 ₽');
  assert.equal(formatMoney(1).replace(/\s/g, ' '), '0,01 ₽');
  assert.equal(formatMoney(Number.MAX_SAFE_INTEGER).replace(/\s/g, ' '), '90 071 992 547 409,91 ₽');
});
