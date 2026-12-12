import { test } from 'node:test';
import assert from 'node:assert/strict';
import { paymentLabel, activationLabel } from './live-order-status.ts';
const base = { payment_status: 'waiting', activation_status: 'waiting', customer_email: null, slip_ref: null };
test('new orders await transfer, not account activation', () => {
  assert.equal(paymentLabel(base), 'Awaiting transfer');
  assert.equal(activationLabel(base), null);
});
test('received screenshot awaits email before review', () => {
  const order = { ...base, slip_ref: 'receipt' };
  assert.equal(paymentLabel(order), 'Waiting for customer email');
  assert.equal(activationLabel(order), null);
});
test('review with screenshot and email has no misleading activation label', () => {
  const order = { ...base, payment_status: 'review', slip_ref: 'receipt', customer_email: 'test@example.com' };
  assert.equal(paymentLabel(order), 'Needs review');
  assert.equal(activationLabel(order), null);
});
test('legacy approved order still waiting for email', () => {
  assert.equal(activationLabel({ ...base, payment_status: 'approved' }), 'Waiting for customer email');
});
test('approved order can be requested or ready', () => {
  for (const [status, label] of [['requested', 'Account requested'], ['ready', 'Account ready']]) {
    assert.equal(activationLabel({ ...base, payment_status: 'approved', activation_status: status, customer_email: 'test@example.com' }), label);
  }
});
test('rejected order has no activation label', () => {
  assert.equal(activationLabel({ ...base, payment_status: 'rejected' }), null);
});
