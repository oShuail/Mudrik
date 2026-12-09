// 3.5 unit tests for the simulated runtime. Run from frontend/: npm run test:unit
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  DEMO_OTP, addToCart, advanceOrder, cartTotal, checkout, createRuntimeStore, initialState, login, optionPrice, pay,
  removeFromCart, verifyOtp, type Product,
} from '../src/lib/mockRuntime.ts';

const latte: Product = {id: 'latte', name: 'لاتيه', price_sar: 16};

test('any phone number logs in, empty input does not', () => {
  assert.equal(login({...initialState(), phoneInput: ''}).ok, false);
  const r = login({...initialState(), phoneInput: '0551234567'});
  assert.equal(r.ok, true);
  assert.equal(r.state.phone, '0551234567');
});

test('plan 3.5 "any phone number works": no Saudi format check', () => {
  for (const phone of ['12345678', '+971501234567', '0551234567']) {
    assert.equal(login({...initialState(), phoneInput: phone}).ok, true, phone);
  }
});

test('runtime messages follow the language toggle', () => {
  const en = {...initialState(), lang: 'en' as const};
  assert.equal(login(en).message, 'Enter your mobile number');
  const r = addToCart({...en, current: {...latte, name_en: 'Latte'}}, null);
  assert.equal(r.message, 'Latte added to cart');
  assert.match(pay(r.state).message, /^Payment successful · SAR 16$/);
});

test('payment never declines a real order; an empty cart is refused at checkout and pay', () => {
  assert.equal(checkout(initialState()).ok, false);
  assert.equal(pay(initialState()).ok, false);
});

test('OTP is always 1234', () => {
  assert.equal(verifyOtp({...initialState(), otpInput: '0000'}).ok, false);
  const ok = verifyOtp({...initialState(), otpInput: DEMO_OTP});
  assert.equal(ok.ok, true);
  assert.equal(ok.state.loggedIn, true);
});

test('cart add, merge, options, remove and totals', () => {
  let s = {...initialState(), current: latte, qty: 2, options: {'حليب الشوفان (+3 ريال)': 3}};
  s = addToCart(s, null).state;
  assert.equal(s.cart.length, 1);
  assert.equal(s.cart[0].unit_sar, 19);
  assert.equal(cartTotal(s.cart), 38);
  s = addToCart({...s, current: latte, qty: 1, options: {'حليب الشوفان (+3 ريال)': 3}}, null).state;
  assert.equal(s.cart[0].qty, 3, 'same product + options merges into one line');
  s = addToCart({...s, current: latte, qty: 1}, null).state;
  assert.equal(s.cart.length, 2, 'different options make a new line');
  assert.equal(cartTotal(s.cart), 19 * 3 + 16);
  s = removeFromCart(s).state;
  assert.equal(s.cart.length, 1);
});

test('add to cart falls back to the first pack item when nothing was chosen', () => {
  const r = addToCart(initialState(), latte);
  assert.equal(r.ok, true);
  assert.equal(r.state.cart[0].productId, 'latte');
  assert.equal(addToCart(initialState(), null).ok, false);
});

test('payment always succeeds on a non-empty cart and creates a demo order', () => {
  assert.equal(pay(initialState()).ok, false);
  const s = addToCart(initialState(), latte).state;
  const paid = pay(s);
  assert.equal(paid.ok, true);
  assert.equal(paid.state.cart.length, 0);
  assert.equal(paid.state.orders[0].total_sar, 16);
  assert.equal(paid.state.orders[0].demo, true);
  let after = advanceOrder(paid.state, 3).state;
  after = advanceOrder(after, 3).state;
  after = advanceOrder(after, 3).state;
  assert.equal(after.orders[0].status, 2, 'status stops at the last step');
});

test('option price is read from the label', () => {
  assert.equal(optionPrice('حليب الشوفان (+3 ريال)'), 3);
  assert.equal(optionPrice('بدون سكر'), 0);
});

test('store runs a full order flow in memory', () => {
  const store = createRuntimeStore();
  const st = () => store.getState();
  st().set({phoneInput: '0500000000'});
  assert.equal(st().run('login').ok, true);
  st().set({otpInput: '1234'});
  assert.equal(st().run('verify_otp').ok, true);
  st().set({current: latte, qty: 2});
  st().toggleOption('حليب الشوفان (+3 ريال)', true);
  assert.equal(st().run('add_to_cart').ok, true);
  assert.equal(st().run('checkout').ok, true);
  assert.equal(st().run('pay').ok, true);
  assert.equal(st().orders[0].total_sar, 38);
  st().tickOrder(3);
  assert.equal(st().orders[0].status, 1);
  st().reset();
  assert.equal(st().orders.length, 0);
});
