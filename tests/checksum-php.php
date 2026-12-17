<?php
// Kira checksum guna kod SDK rasmi Bayarcash (trait) untuk dibandingkan dengan JS.
require $argv[1] . '/src/Actions/ChecksumGenerator.php';
require $argv[1] . '/src/Actions/CallbackVerifications.php';
class T { use Bayarcash\Actions\ChecksumGenerator; use Bayarcash\Actions\CallbackVerifications; }
$t = new T();
$secret = 'rahsia-ujian-123';
$intent = ['portal_key'=>'pk','order_number'=>'PY-2026-000123','amount'=>'120.00','payer_name'=>'AHMAD BIN ALI','payer_email'=>'a@b.com'];
$intentCh = $intent + ['payment_channel'=>[1,5]];
$cb = ['record_type'=>'transaction','transaction_id'=>'trx_1','exchange_reference_number'=>'1-1','exchange_transaction_id'=>'X1','order_number'=>'PY-2026-000123','currency'=>'MYR','amount'=>'120.00','payer_name'=>'AHMAD BIN ALI','payer_email'=>'a@b.com','payer_bank_name'=>'Maybank2U','status'=>'3','status_description'=>'Approved','datetime'=>'2026-12-11 10:00:00'];
$cbSigned = $t->createChecksumValue($secret, $cb);
$cb['checksum'] = $cbSigned;
echo json_encode([
  'intent' => $t->createPaymentIntentChecksumValue($secret, $intent),
  'intent_ch' => $t->createPaymentIntentChecksumValue($secret, $intentCh),
  'callback' => $cbSigned,
  'callback_verify' => $t->verifyTransactionCallbackData($cb, $secret),
]);
