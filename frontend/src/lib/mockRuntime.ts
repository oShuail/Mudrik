// 3.5: simulated runtime for the prototype (build spec section 10). Browser memory only:
// any phone number "logs in", the OTP is always 1234, payment always succeeds and is labelled demo.
// Never collects real credentials or payment details, never calls a server.
import {createStore} from 'zustand/vanilla';
import type {MockActionName} from './contracts';
import type {Lang} from './i18n';

export const DEMO_OTP = '1234';
export const ORDER_STEPS_DEFAULT = 3;

export interface Product { id: string; name: string; name_en?: string; price_sar: number }
export interface CartLine { key: string; productId: string; name: string; name_en?: string; unit_sar: number; qty: number; options: string[] }
export interface Order { id: string; lines: CartLine[]; total_sar: number; status: number; demo: true }

export interface RuntimeState {
  phoneInput: string;
  otpInput: string;
  phone: string | null;     // set after "login"
  loggedIn: boolean;        // set after verify_otp
  current: Product | null;  // product chosen in a grid/card
  qty: number;
  options: Record<string, number>; // selected option label -> extra SAR
  cart: CartLine[];
  orders: Order[];
  lang: Lang;               // language of runtime messages; spec text is not translated
}

export interface ActionResult { ok: boolean; message: string; state: RuntimeState }

export const initialState = (): RuntimeState => ({
  phoneInput: '', otpInput: '', phone: null, loggedIn: false, current: null, qty: 1, options: {},
  cart: [], orders: [], lang: 'ar',
});

// Runtime messages in both languages (shown as toasts).
const MSG = {
  ar: {
    phone: 'أدخل رقم جوالك', sent: (c: string) => `أرسلنا لك رمز التحقق (جرّب ${c})`,
    otpBad: (c: string) => `الرمز غير صحيح، جرّب ${c}`, signedIn: 'أهلاً بك',
    pick: 'اختر منتجاً أولاً', added: (n: string) => `أضيف ${n} للسلة`, empty: 'السلة فارغة',
    removed: 'تمت الإزالة من السلة', review: 'راجع طلبك', paid: (t: number) => `تم الدفع بنجاح · ${t} ريال`,
    noOrder: 'لا يوجد طلب', ready: 'الطلب جاهز', updated: 'تحدّثت حالة الطلب', unknown: 'إجراء غير معروف',
  },
  en: {
    phone: 'Enter your mobile number', sent: (c: string) => `We sent you a code (try ${c})`,
    otpBad: (c: string) => `Wrong code, try ${c}`, signedIn: 'Welcome',
    pick: 'Choose an item first', added: (n: string) => `${n} added to cart`, empty: 'Your cart is empty',
    removed: 'Removed from cart', review: 'Review your order', paid: (t: number) => `Payment successful · SAR ${t}`,
    noOrder: 'No order yet', ready: 'Order is ready', updated: 'Order status updated', unknown: 'Unknown action',
  },
};
const msg = (s: RuntimeState) => MSG[s.lang] ?? MSG.ar;

/** Extra price written in an option label, e.g. "حليب الشوفان (+3 ريال)" -> 3. */
export const optionPrice = (label: string): number => {
  const m = label.match(/\+\s*(\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) : 0;
};

export const cartTotal = (cart: CartLine[]): number =>
  Math.round(cart.reduce((sum, l) => sum + l.unit_sar * l.qty, 0) * 100) / 100;

export const cartCount = (cart: CartLine[]): number => cart.reduce((n, l) => n + l.qty, 0);

// ---- pure reducers (unit-tested in frontend/tests/mockRuntime.test.ts) ---------------------
const done = (state: RuntimeState, message: string): ActionResult => ({ok: true, message, state});
const fail = (state: RuntimeState, message: string): ActionResult => ({ok: false, message, state});

export function login(s: RuntimeState): ActionResult {
  // Plan 3.5: "any phone number works". Only an empty field is refused; there is no format check.
  const digits = s.phoneInput.replace(/\D/g, '').slice(0, 15);
  if (!digits) return fail(s, msg(s).phone);
  return done({...s, phone: digits, otpInput: ''}, msg(s).sent(DEMO_OTP));
}

export function verifyOtp(s: RuntimeState): ActionResult {
  if (s.otpInput !== DEMO_OTP) return fail(s, msg(s).otpBad(DEMO_OTP));
  return done({...s, loggedIn: true, phone: s.phone ?? 'demo'}, msg(s).signedIn);
}

export function addToCart(s: RuntimeState, fallback: Product | null): ActionResult {
  const product = s.current ?? fallback;
  if (!product) return fail(s, msg(s).pick);
  const options = Object.keys(s.options).sort();
  const unit = product.price_sar + options.reduce((sum, o) => sum + s.options[o], 0);
  const key = `${product.id}|${options.join('|')}`;
  const qty = Math.max(1, s.qty);
  const existing = s.cart.find(l => l.key === key);
  const cart = existing
    ? s.cart.map(l => (l.key === key ? {...l, qty: l.qty + qty} : l))
    : [...s.cart, {key, productId: product.id, name: product.name, name_en: product.name_en, unit_sar: unit, qty, options}];
  return done({...s, cart, qty: 1, options: {}}, msg(s).added(s.lang === 'en' && product.name_en ? product.name_en : product.name));
}

export function removeFromCart(s: RuntimeState, key?: string): ActionResult {
  if (!s.cart.length) return fail(s, msg(s).empty);
  const target = key ?? s.cart[s.cart.length - 1].key;
  return done({...s, cart: s.cart.filter(l => l.key !== target)}, msg(s).removed);
}

export function setLineQty(s: RuntimeState, key: string, qty: number): RuntimeState {
  const cart = qty <= 0 ? s.cart.filter(l => l.key !== key) : s.cart.map(l => (l.key === key ? {...l, qty} : l));
  return {...s, cart};
}

export function checkout(s: RuntimeState): ActionResult {
  return s.cart.length ? done(s, msg(s).review) : fail(s, msg(s).empty);
}

export function pay(s: RuntimeState): ActionResult {
  if (!s.cart.length) return fail(s, msg(s).empty);
  const order: Order = {id: `demo-${s.orders.length + 1}`, lines: s.cart, total_sar: cartTotal(s.cart), status: 0, demo: true};
  return done({...s, cart: [], orders: [order, ...s.orders]}, msg(s).paid(order.total_sar));
}

export function advanceOrder(s: RuntimeState, steps = ORDER_STEPS_DEFAULT): ActionResult {
  const [latest, ...rest] = s.orders;
  if (!latest) return fail(s, msg(s).noOrder);
  if (latest.status >= steps - 1) return done(s, msg(s).ready);
  return done({...s, orders: [{...latest, status: latest.status + 1}, ...rest]}, msg(s).updated);
}

export function runAction(s: RuntimeState, name: MockActionName, fallback: Product | null = null): ActionResult {
  switch (name) {
    case 'login': return login(s);
    case 'verify_otp': return verifyOtp(s);
    case 'add_to_cart': return addToCart(s, fallback);
    case 'remove_from_cart': return removeFromCart(s);
    case 'checkout': return checkout(s);
    case 'pay': return pay(s);
    case 'advance_order': return advanceOrder(s);
    default: return fail(s, msg(s).unknown);
  }
}

// ---- store ------------------------------------------------------------------------------------
export interface RuntimeStore extends RuntimeState {
  set: (patch: Partial<RuntimeState>) => void;
  toggleOption: (label: string, on: boolean) => void;
  setLineQty: (key: string, qty: number) => void;
  run: (name: MockActionName, fallback?: Product | null) => {ok: boolean; message: string};
  tickOrder: (steps: number) => void;
  reset: () => void;
}

export function createRuntimeStore() {
  return createStore<RuntimeStore>()((setState, get) => {
    const apply = (next: RuntimeState) => setState(next);
    return {
      ...initialState(),
      set: patch => setState(patch),
      toggleOption: (label, on) => {
        const options = {...get().options};
        if (on) options[label] = optionPrice(label); else delete options[label];
        setState({options});
      },
      setLineQty: (key, qty) => apply(setLineQty(get(), key, qty)),
      run: (name, fallback = null) => {
        const result = runAction(get(), name, fallback);
        apply(result.state);
        return {ok: result.ok, message: result.message};
      },
      tickOrder: steps => apply(advanceOrder(get(), steps).state),
      reset: () => setState({...initialState(), lang: get().lang}),
    };
  });
}

export type RuntimeStoreApi = ReturnType<typeof createRuntimeStore>;
