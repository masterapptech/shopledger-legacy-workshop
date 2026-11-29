var test = require('node:test');
var assert = require('node:assert/strict');

var invoice = require('../lib/invoice');
var pricing = require('../lib/pricing');
var reports = require('../lib/reports');

function makeOrder(coupon) {
  // This mirrors the item shape persisted by routes/orders.js: HSN is kept,
  // but gstRate is not copied onto the order line.
  var items = [{
    id: 41,
    sku: 'RICE-1',
    name: 'Rice',
    hsn: '1006',
    price: 600,
    qty: 1
  }];
  var figures = pricing.computeTotals(items, coupon || '');

  return {
    id: 901,
    date: '2026-11-29',
    customer: 'Test customer',
    paymentMode: 'cash',
    status: 'completed',
    items: items,
    coupon: coupon || '',
    subtotal: figures.subtotal,
    discount: figures.discount,
    tax: figures.tax,
    total: figures.total
  };
}

test('invoice uses the HSN slab recorded on the order line', function () {
  var order = makeOrder('');
  var figures = invoice.computeInvoiceFigures(order);

  assert.equal(order.subtotal, 600);
  assert.equal(order.tax, 30);
  assert.equal(order.total, 630);
  assert.equal(figures.subtotal, 600);
  assert.equal(figures.tax, 30);
  assert.equal(figures.cgst, 15);
  assert.equal(figures.sgst, 15);
  assert.equal(figures.total, 630);
  assert.equal(figures.rows[0].gstPercent, 5);
  assert.equal(figures.rows[0].lineTax, 30);
});

test('SAVE10 invoice discount and GST match the billed figures and reconciliation has no variance', function () {
  var order = makeOrder('SAVE10');
  var figures = invoice.computeInvoiceFigures(order);
  var reconciliation = reports.getGstReconciliation({ orders: [order] });

  assert.deepEqual(
    [order.subtotal, order.discount, order.tax, order.total],
    [600, 60, 27, 567]
  );
  assert.deepEqual(
    [figures.subtotal, figures.discount, figures.tax, figures.total],
    [600, 60, 27, 567]
  );
  assert.equal(reconciliation.totalChecked, 1);
  assert.equal(reconciliation.mismatchCount, 0);
  assert.equal(reconciliation.totalDelta, 0);
  assert.deepEqual(
    [reconciliation.rows[0].delta, reconciliation.rows[0].matched],
    [0, true]
  );
});

test('rendered invoice prints billed HSN GST and total without a mismatch notice', function () {
  var order = makeOrder('');
  var html = invoice.render(order);

  assert.match(html, /<td class="r">5%<\/td>/);
  assert.match(html, /<td class="r">₹30\.00<\/td>/);
  assert.match(html, /<td class="r">₹630\.00<\/td>/);
  assert.doesNotMatch(html, /Accountant Reconciliation Notice/);
});
