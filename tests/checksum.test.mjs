// Bandingkan checksum JS (src/lib/bayarcash.js) dengan SDK PHP rasmi Bayarcash.
// Guna: node tests/checksum.test.mjs <laluan ke bayarcash-php-sdk>
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { paymentIntentChecksum, verifyTransactionCallback } from '../src/lib/bayarcash.js';

const sdk = process.argv[2];
if (!sdk) { console.log('DILANGKAU: beri laluan SDK PHP Bayarcash, cth node tests/checksum.test.mjs ../bayarcash-php-sdk'); process.exit(0); }
const php = JSON.parse(execFileSync('php', [new URL('./checksum-php.php', import.meta.url).pathname, sdk]).toString());
const secret = 'rahsia-ujian-123';
const intent = { portal_key: 'pk', order_number: 'PY-2026-000123', amount: '120.00', payer_name: 'AHMAD BIN ALI', payer_email: 'a@b.com' };
assert.equal(await paymentIntentChecksum(secret, intent), php.intent, 'checksum intent');
assert.equal(await paymentIntentChecksum(secret, { ...intent, payment_channel: [1, 5] }), php.intent_ch, 'checksum intent + channel');
const cb = { record_type: 'transaction', transaction_id: 'trx_1', exchange_reference_number: '1-1', exchange_transaction_id: 'X1', order_number: 'PY-2026-000123', currency: 'MYR', amount: '120.00', payer_name: 'AHMAD BIN ALI', payer_email: 'a@b.com', payer_bank_name: 'Maybank2U', status: '3', status_description: 'Approved', datetime: '2026-12-11 10:00:00' };
assert.equal(php.callback_verify, true);
assert.equal(await verifyTransactionCallback({ ...cb, checksum: php.callback }, secret), true, 'callback sah');
assert.equal(await verifyTransactionCallback({ ...cb, amount: '1.00', checksum: php.callback }, secret), false, 'jumlah diubah');
console.log('LULUS: checksum Bayarcash JS sepadan dengan SDK PHP rasmi');
