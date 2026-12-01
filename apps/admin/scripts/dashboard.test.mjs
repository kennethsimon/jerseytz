import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ranges, selectRange } from '../lib/dashboard.ts';
import { fixtureDashboard } from '../lib/fixtures.ts';
import { formatMoney } from '../lib/format.ts';

test('date ranges reject unknown and repeated input', () => {
  assert.equal(selectRange().id, '30d');
  assert.equal(selectRange('missing').id, '30d');
  assert.equal(selectRange(['7d', '90d']).id, '30d');
  assert.equal(selectRange('90d').aggregation, 'week');
});

test('revenue, order statuses and comparisons reconcile across all preview ranges', () => {
  for (const range of ranges) {
    const result = fixtureDashboard(range);
    assert.equal(result.source, 'preview');
    assert.equal(result.currency, 'TZS');
    assert.equal(result.revenue[0].start, result.period.start);
    assert.equal(result.revenue.at(-1).end, result.period.end);
    const date = value => Date.parse(value);
    const day = 86_400_000;
    assert.equal(date(result.period.end) - date(result.period.start), (range.days - 1) * day);
    assert.equal(date(result.period.start) - date(result.comparison.end), day);
    result.revenue.slice(1).forEach((point, index) => assert.equal(date(point.start) - date(result.revenue[index].end), day));
    assert.equal(result.revenue.reduce((total, point) => total + point.revenue, 0), result.metrics.revenue.value);
    const paid = result.payments.find(entry => entry.status === 'paid').count;
    assert.equal(result.payments.reduce((total, entry) => total + entry.count, 0), result.metrics.orders.value);
    assert.equal(result.fulfillment.reduce((total, entry) => total + entry.count, 0), paid);
    assert.equal(result.metrics.average.value, result.metrics.revenue.value / paid);
    assert.ok(result.metrics.customers.value <= result.metrics.orders.value);
    assert.match(formatMoney(result.metrics.revenue.value), /^TZS\s+[\d,]+$/);
    assert.ok(result.orders.every(order => order.date >= result.period.start && order.date <= result.period.end));
  }
});

test('range expansion preserves overlapping dates and the independent inventory snapshot', () => {
  const week = fixtureDashboard(selectRange('7d'));
  const month = fixtureDashboard(selectRange('30d'));
  assert.deepEqual(month.revenue.slice(-7), week.revenue);
  assert.equal(fixtureDashboard(selectRange('90d')).revenue.length, 13);
  assert.ok(fixtureDashboard(selectRange('365d')).revenue.length <= 13);
  assert.ok(month.metrics.revenue.value > week.metrics.revenue.value);
  assert.deepEqual(month.inventory, week.inventory);
  assert.equal(month.attention.find(item => item.id === 'out-of-stock').count, month.inventory.outOfStock);
  assert.ok(month.products.every((item, index) => index === 0 || month.products[index - 1].units >= item.units));
});
