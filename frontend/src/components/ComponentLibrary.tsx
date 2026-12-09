'use client';
// 3.2: fixed component registry. Draws spec components from whitelisted props only.
// 3.5: input and commerce components read/write the simulated runtime store (browser memory only).
// No eval, generated React, dangerouslySetInnerHTML, external URLs or code execution.
// Pictures are local SVG illustrations (ProtoArt) and icons are inline SVG (ProtoIcons).
import {useEffect, useState, type CSSProperties, type ReactNode} from 'react';
import {useStore} from 'zustand';
import type {Action, AppCategory, AppSpec, Component, ComponentType, ScreenTemplate} from '../lib/contracts';
import {findItem, resolvePack, type MockItem} from '../lib/mockData';
import {cartTotal, type Product, type RuntimeStoreApi} from '../lib/mockRuntime';
import {UI, localName, sar, type Lang} from '../lib/i18n';
import {Art, artKind, type ArtKind} from './ProtoArt';
import {PIcon, iconForScreen} from './ProtoIcons';

export interface RenderContext {
  onAction: (action: Action, componentId: string) => void;
  editMode: boolean;
  selectedId: string | null;
  onSelect: (componentId: string) => void;
  /** Screen titles for navigation tabs (id -> title). */
  screenTitles: Record<string, string>;
  spec: AppSpec;
  screenTemplate: ScreenTemplate;
  runtime: RuntimeStoreApi;
  /** Language of renderer-owned text; spec text is shown as written. */
  lang: Lang;
  /** The spec has Arabic and English: the app bar offers a language button. */
  bilingual?: boolean;
  toggleLang?: () => void;
}

// ---- safe prop readers (anything else in props is ignored) --------------
type Props = Record<string, unknown> | undefined;
const str = (p: Props, k: string, d = ''): string => (typeof p?.[k] === 'string' ? (p[k] as string) : d);
const num = (p: Props, k: string, d: number): number =>
  typeof p?.[k] === 'number' && Number.isFinite(p[k] as number) ? (p[k] as number) : d;
const bool = (p: Props, k: string): boolean => p?.[k] === true;
const strList = (p: Props, k: string): string[] =>
  Array.isArray(p?.[k]) ? (p[k] as unknown[]).filter((v): v is string => typeof v === 'string').slice(0, 12) : [];
const oneOf = <T extends string>(value: string, allowed: readonly T[], d: T): T =>
  (allowed as readonly string[]).includes(value) ? (value as T) : d;
/** 3.4 cosmetic props (same rules as backend/services/patch.py PROP_RULES). They override the
 *  theme tokens for this component only, so every child keeps reading the CSS variables. */
const SPACING = {sm: '4px', md: '12px', lg: '20px'} as const;
const FONT_SIZE = {sm: '.9rem', md: '1.05rem', lg: '1.3rem'} as const;
function look(p: Props, colorAs: 'primary' | 'text' = 'primary'): CSSProperties {
  const style: Record<string, string> = {};
  const color = str(p, 'color');
  if (/^#[0-9A-Fa-f]{6}$/.test(color)) style[colorAs === 'text' ? 'color' : '--p-primary'] = color;
  const radius = num(p, 'radius', -1);
  if (Number.isInteger(radius) && radius >= 0 && radius <= 32) style['--p-radius'] = `${radius}px`;
  const spacing = str(p, 'spacing');
  if (spacing in SPACING) style['--p-gap'] = SPACING[spacing as keyof typeof SPACING];
  return style as CSSProperties;
}
const fontSize = (p: Props): CSSProperties => {
  const size = str(p, 'size');
  return size in FONT_SIZE ? {fontSize: FONT_SIZE[size as keyof typeof FONT_SIZE]} : {};
};
const toProduct = (item: MockItem): Product => ({id: item.id, name: item.name, name_en: item.name_en, price_sar: item.price_sar});

const DEFAULT_ART: Record<AppCategory, ArtKind> = {ordering: 'cup', booking: 'scissors', listings: 'villa'};
const describe = (item: MockItem | undefined, lang: Lang): string =>
  item ? (lang === 'en' && item.description_en ? item.description_en : item.description) : '';
const tagOf = (item: MockItem, lang: Lang): string | undefined => (lang === 'en' ? item.tag_en ?? item.tag : item.tag);
const ratingOf = (id: string): string => {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) % 5;
  return (4.5 + h / 10).toFixed(1);
};
/** Price label that fits the category: monthly rent for listings, plain price otherwise. */
const priceLabel = (n: number, lang: Lang, category: AppCategory): string =>
  category === 'listings' ? (lang === 'en' ? `SAR ${n.toLocaleString('en-US')} / mo` : `${n.toLocaleString('en-US')} ريال / شهر`) : sar(n, lang);

function Stepper({value, min, max, onChange}: {value: number; min: number; max: number; onChange: (v: number) => void}) {
  return (
    <div className="p-stepper">
      <button type="button" aria-label="decrease" onClick={() => onChange(Math.max(min, value - 1))}><PIcon name="minus" size={16} stroke={2.4} /></button>
      <output>{value}</output>
      <button type="button" aria-label="increase" onClick={() => onChange(Math.min(max, value + 1))}><PIcon name="plus" size={16} stroke={2.4} /></button>
    </div>
  );
}

function QuantityControl({ctx, min, max, label}: {ctx: RenderContext; min: number; max: number; label: string}) {
  const qty = useStore(ctx.runtime, s => s.qty);
  const set = useStore(ctx.runtime, s => s.set);
  return (
    <div className="p-qty">
      <span>{label}</span>
      <Stepper value={Math.min(max, Math.max(min, qty))} min={min} max={max} onChange={v => set({qty: v})} />
    </div>
  );
}

function OptionToggle({ctx, label}: {ctx: RenderContext; label: string}) {
  const on = useStore(ctx.runtime, s => label in s.options);
  const toggle = useStore(ctx.runtime, s => s.toggleOption);
  return (
    <label className="p-toggle">
      <span>{label}</span>
      <input type="checkbox" role="switch" checked={on} onChange={e => toggle(label, e.target.checked)} />
    </label>
  );
}

function Chips({items}: {items: string[]}) {
  const [active, setActive] = useState(0);
  return (
    <div className="p-tabbar" role="tablist">
      {items.map((item, i) => (
        <button key={i} type="button" role="tab" aria-selected={i === active} onClick={() => setActive(i)}>{item}</button>
      ))}
    </div>
  );
}

/** Seven days from today to pick from, shown above the time slots of a booking screen. */
function DayStrip({lang}: {lang: Lang}) {
  const [days, setDays] = useState<{wd: string; d: number}[]>([]);
  const [active, setActive] = useState(0);
  useEffect(() => {
    const wd = new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'ar-SA-u-nu-latn', {weekday: 'short'});
    const now = new Date();
    setDays(Array.from({length: 7}, (_, i) => { const x = new Date(now); x.setDate(now.getDate() + i); return {wd: wd.format(x), d: x.getDate()}; }));
  }, [lang]);
  return (
    <div className="p-days" role="tablist">
      {days.map((x, i) => (
        <button key={i} type="button" role="tab" aria-selected={i === active} onClick={() => setActive(i)}>
          <small>{x.wd}</small><strong>{x.d}</strong>
        </button>
      ))}
    </div>
  );
}

function Field({ctx, p}: {ctx: RenderContext; p: Props}) {
  const kind = oneOf(str(p, 'input', 'text'), ['text', 'phone', 'email'] as const, 'text');
  const phone = useStore(ctx.runtime, s => s.phoneInput);
  const set = useStore(ctx.runtime, s => s.set);
  const [local, setLocal] = useState('');
  const bound = kind === 'phone';
  return (
    <label className="p-field" style={look(p)}>
      <span>{str(p, 'label')}</span>
      <div className="p-input" data-kind={kind}>
        {bound && <b className="p-prefix" dir="ltr">+966</b>}
        <input type={kind === 'phone' ? 'tel' : kind} inputMode={bound ? 'tel' : undefined} placeholder={str(p, 'placeholder')}
          dir="auto" autoComplete="off" value={bound ? phone : local}
          onChange={e => (bound ? set({phoneInput: e.target.value.replace(/[^\d+]/g, '').slice(0, 15)}) : setLocal(e.target.value))} />
      </div>
    </label>
  );
}

function OtpBoxes({ctx, length}: {ctx: RenderContext; length: number}) {
  const code = useStore(ctx.runtime, s => s.otpInput);
  const set = useStore(ctx.runtime, s => s.set);
  return (
    <div className="p-otp" dir="ltr">
      {Array.from({length}, (_, i) => (
        <span key={i} className="p-otp-box" data-filled={!!code[i]} data-active={code.length === i}>{code[i] ?? ''}</span>
      ))}
      <input className="p-otp-input" inputMode="numeric" autoComplete="one-time-code" maxLength={length} value={code} aria-label="OTP"
        onChange={e => set({otpInput: e.target.value.replace(/\D/g, '').slice(0, length)})} />
    </div>
  );
}

function Grid({c, ctx, columns}: {c: Component; ctx: RenderContext; columns: number}) {
  // radius/spacing set --p-radius/--p-gap for the cards inside the grid
  const set = useStore(ctx.runtime, s => s.set);
  const [group, setGroup] = useState('all');
  const t = UI[ctx.lang];
  const category = ctx.spec.meta.category;
  const pack = resolvePack(str(c.props, 'data'), ctx.spec.mock_data, category);
  const items = group === 'all' ? pack.items : pack.items.filter(i => i.group === group);
  const heading = category === 'ordering' ? t.popular : category === 'booking' ? t.servicesHead : t.featured;
  return (
    <section className="p-catalog" style={look(c.props)}>
      {pack.groups && pack.groups.length > 1 && (
        <div className="p-tabbar p-groups" role="tablist">
          {[{id: 'all', name: t.all, name_en: t.all}, ...pack.groups].map(g => (
            <button key={g.id} type="button" role="tab" aria-selected={group === g.id} onClick={() => setGroup(g.id)}>
              {ctx.lang === 'en' ? g.name_en : g.name}
            </button>
          ))}
        </div>
      )}
      <h3 className="p-section">{heading}</h3>
      <div className="p-grid" data-columns={columns} style={{gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`}}>
        {items.map((item, i) => (
          <button key={item.id} type="button" className="p-card" data-category={category}
            onClick={() => { set({current: toProduct(item), qty: 1, options: {}}); if (c.action) ctx.onAction(c.action, c.id); }}>
            <div className="p-card-media">
              <Art name={localName(item, ctx.lang)} id={item.id} variant={i} kind={artKind(item.name_en, item.id) === 'bag' ? DEFAULT_ART[category] : undefined} />
              {tagOf(item, ctx.lang) && <span className="p-tag">{tagOf(item, ctx.lang)}</span>}
            </div>
            <div className="p-card-body">
              <strong>{localName(item, ctx.lang)}</strong>
              <small>{describe(item, ctx.lang)}</small>
              <div className="p-card-foot">
                <b>{priceLabel(item.price_sar, ctx.lang, category)}</b>
                <span className="p-add" aria-hidden="true"><PIcon name="plus" size={18} stroke={2.5} /></span>
              </div>
            </div>
          </button>
        ))}
      </div>
    </section>
  );
}

function Cart({ctx}: {ctx: RenderContext}) {
  const cart = useStore(ctx.runtime, s => s.cart);
  const setLineQty = useStore(ctx.runtime, s => s.setLineQty);
  const t = UI[ctx.lang];
  if (!cart.length) return <div className="p-empty"><Art name="" kind="empty" /><span>{t.cartEmpty}</span></div>;
  const total = cartTotal(cart);
  return (
    <div className="p-cart">
      {cart.map(line => (
        <div key={line.key} className="p-cart-line">
          <Art name={line.name_en ?? line.name} id={line.productId} kind={artKind(line.name_en ?? line.name, line.productId) === 'bag' ? DEFAULT_ART[ctx.spec.meta.category] : undefined} />
          <div className="p-cart-info">
            <strong>{localName(line, ctx.lang)}</strong>
            {line.options.length > 0 && <small>{line.options.join(ctx.lang === 'en' ? ', ' : '، ')}</small>}
            <b>{sar(line.unit_sar * line.qty, ctx.lang)}</b>
          </div>
          <Stepper value={line.qty} min={0} max={20} onChange={v => setLineQty(line.key, v)} />
        </div>
      ))}
      <div className="p-cart-total">
        <span>{t.total}</span><strong>{sar(total, ctx.lang)}</strong>
      </div>
    </div>
  );
}

const METHOD: Record<string, {icon: string; ar: string; en: string}> = {
  mada: {icon: 'card', ar: 'مدى', en: 'mada'},
  apple_pay: {icon: 'phone', ar: 'Apple Pay', en: 'Apple Pay'},
  stc_pay: {icon: 'phone', ar: 'stc pay', en: 'stc pay'},
  cash: {icon: 'cash', ar: 'الدفع عند الاستلام', en: 'Cash on pickup'},
};

function Payment({ctx, methods}: {ctx: RenderContext; methods: string[]}) {
  const total = useStore(ctx.runtime, s => cartTotal(s.cart));
  const t = UI[ctx.lang];
  const list = methods.length ? methods : ['mada'];
  const [picked, setPicked] = useState(list[0]);
  return (
    <div className="p-sheet">
      <div className="p-amount"><span>{t.amount}</span><strong>{sar(total, ctx.lang)}</strong></div>
      <h3 className="p-section">{t.payTitle}</h3>
      <div className="p-methods" role="radiogroup">
        {list.map(m => {
          const info = METHOD[m];
          return (
            <button key={m} type="button" role="radio" aria-checked={picked === m} className="p-method" onClick={() => setPicked(m)}>
              <span className="p-method-icon"><PIcon name={info?.icon ?? 'card'} size={20} /></span>
              <span>{info ? (ctx.lang === 'en' ? info.en : info.ar) : m}</span>
              <i className="p-radio" aria-hidden="true">{picked === m && <PIcon name="check" size={14} stroke={3} />}</i>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Timeline({ctx, steps}: {ctx: RenderContext; steps: string[]}) {
  const order = useStore(ctx.runtime, s => s.orders[0]);
  const tick = useStore(ctx.runtime, s => s.tickOrder);
  const status = order?.status ?? -1;
  useEffect(() => {
    if (!order || status >= steps.length - 1 || ctx.editMode) return;
    const timer = setTimeout(() => tick(steps.length), 4000); // status advances on a timer
    return () => clearTimeout(timer);
  }, [order, status, steps.length, tick, ctx.editMode]);
  return (
    <div className="p-track">
      {order && <p className="p-order-id">{UI[ctx.lang].demoOrder} <bdi>{order.id}</bdi> · <bdi>{sar(order.total_sar, ctx.lang)}</bdi></p>}
      <ol className="p-timeline">
        {steps.map((s, i) => (
          <li key={i} data-done={i <= status} data-current={i === status} aria-current={i === status ? 'step' : undefined}>
            <i className="p-dot">{i <= status && <PIcon name="check" size={13} stroke={3} />}</i><span>{s}</span>
          </li>
        ))}
      </ol>
      {/* Static, local map: no map service, no location data. */}
      <figure className="p-map">
        <img src="/mock/static-map.svg" alt={UI[ctx.lang].map} width={320} height={180} />
        <figcaption><PIcon name="pin" size={14} />{UI[ctx.lang].map}</figcaption>
      </figure>
    </div>
  );
}

function Empty({ctx, label}: {ctx: RenderContext; label: string}) {
  const orders = useStore(ctx.runtime, s => s.orders);
  if (ctx.screenTemplate === 'orders_list' && orders.length) {
    return (
      <div className="p-orders">
        {orders.map(o => (
          <div key={o.id} className="p-listitem"><span className="p-li-icon"><PIcon name="receipt" size={20} /></span>
            <div><strong><bdi>{o.id}</bdi></strong><span><bdi>{sar(o.total_sar, ctx.lang)}</bdi></span></div></div>
        ))}
      </div>
    );
  }
  return <div className="p-empty"><Art name="" kind="empty" /><span>{label}</span></div>;
}

/** Big picture on a detail screen, with the name, rating, description and price of the chosen item. */
function Hero({c, ctx}: {c: Component; ctx: RenderContext}) {
  const current = useStore(ctx.runtime, s => s.current);
  const category = ctx.spec.meta.category;
  const fallback = resolvePack(undefined, ctx.spec.mock_data, category).items[0];
  const item = findItem(current?.id) ?? fallback;
  const detail = ctx.screenTemplate === 'product_detail' || ctx.screenTemplate === 'listing_detail';
  if (!detail) {
    return <div style={look(c.props)}><Art name={str(c.props, 'alt')} kind={DEFAULT_ART[category]} /></div>;
  }
  const name = current ? localName(current, ctx.lang) : localName(item, ctx.lang);
  const price = current?.price_sar ?? item.price_sar;
  const kind = artKind(item.name_en, item.id);
  return (
    <div className="p-hero" style={look(c.props)}>
      <div className="p-hero-art"><Art name={name} id={item.id} kind={kind === 'bag' ? DEFAULT_ART[category] : undefined} /></div>
      <div className="p-hero-info">
        <div className="p-hero-title"><h3>{name}</h3><b>{priceLabel(price, ctx.lang, category)}</b></div>
        <div className="p-hero-meta">
          <span className="p-rate"><PIcon name="star" size={14} stroke={0} />{ratingOf(item.id)}</span>
          {tagOf(item, ctx.lang) && <span className="p-tag-inline">{tagOf(item, ctx.lang)}</span>}
        </div>
        <p>{describe(item, ctx.lang)}</p>
      </div>
    </div>
  );
}

function AppBar({c, ctx}: {c: Component; ctx: RenderContext}) {
  const p = c.props;
  const t = UI[ctx.lang];
  const count = useStore(ctx.runtime, s => s.cart.reduce((n, l) => n + l.qty, 0));
  const tpl = ctx.screenTemplate;
  const variant = tpl === 'login' || tpl === 'otp' ? 'hero' : tpl === 'catalog_home' || tpl === 'search_results' ? 'home' : 'plain';
  const label = str(p, 'label');
  const cartScreen = 's_cart' in ctx.screenTitles;
  return (
    <header className="p-appbar" data-variant={variant}>
      {bool(p, 'back') && (
        <button type="button" className="p-back" aria-label={t.back} onClick={() => ctx.onAction({type: 'back'}, c.id)}><PIcon name="back" size={20} stroke={2.4} /></button>
      )}
      {variant === 'hero' && <span className="p-logo" aria-hidden="true">{(ctx.spec.meta.name || label).trim().slice(0, 1).toUpperCase()}</span>}
      <h2>{label}</h2>
      {variant === 'home' && (
        <div className="p-appbar-actions">
          {ctx.bilingual && <button type="button" className="p-circle" aria-label={t.toLang} onClick={ctx.toggleLang}><PIcon name="globe" size={20} /></button>}
          {cartScreen && (
            <button type="button" className="p-circle" aria-label={ctx.screenTitles.s_cart} onClick={() => ctx.onAction({type: 'navigate', screen_id: 's_cart'}, c.id)}>
              <PIcon name="bag" size={20} />{count > 0 && <em className="p-badge">{count}</em>}
            </button>
          )}
        </div>
      )}
    </header>
  );
}

function Banner({c, ctx}: {c: Component; ctx: RenderContext}) {
  const p = c.props;
  const label = str(p, 'label');
  const category = ctx.spec.meta.category;
  const kind = artKind(label);
  return (
    <div className="p-banner" style={{...look(p), ...fontSize(p)}}>
      <strong>{label}</strong>
      <div className="p-banner-art"><Art name={label} kind={kind === 'bag' ? DEFAULT_ART[category] : kind} /></div>
    </div>
  );
}

function body(c: Component, ctx: RenderContext): ReactNode {
  const p = c.props;
  const act = () => { if (c.action) ctx.onAction(c.action, c.id); };
  switch (c.type) {
    case 'AppBar':
      return <AppBar c={c} ctx={ctx} />;
    case 'BottomTabs':
    case 'TabBar': {
      const items = strList(p, 'items');
      const slots = ctx.screenTemplate === 'booking_calendar';
      return (
        <>
          {slots && <><h3 className="p-section">{UI[ctx.lang].pickDay}</h3><DayStrip lang={ctx.lang} /><h3 className="p-section">{UI[ctx.lang].pickTime}</h3></>}
          <Chips items={items.length ? items : Object.values(ctx.screenTitles).slice(0, 5)} />
        </>
      );
    }
    case 'Banner':
      return <Banner c={c} ctx={ctx} />;
    case 'Text':
      return <p className="p-text" style={{...look(p, 'text'), ...fontSize(p)}}>{str(p, 'text')}</p>;
    case 'Image':
      return <Hero c={c} ctx={ctx} />;
    case 'ProductGrid':
      return <Grid c={c} ctx={ctx} columns={Math.min(3, Math.max(1, num(p, 'columns', 2)))} />;
    case 'ProductCard': {
      const product: Product = {id: c.id, name: str(p, 'title', UI[ctx.lang].item), price_sar: Math.max(0, num(p, 'price_sar', 0))};
      return (
        <button type="button" className="p-card"
          onClick={() => { ctx.runtime.getState().set({current: product, qty: 1, options: {}}); act(); }}>
          <div className="p-card-media"><Art name={product.name} kind={artKind(product.name) === 'bag' ? DEFAULT_ART[ctx.spec.meta.category] : undefined} /></div>
          <div className="p-card-body">
            <strong>{product.name}</strong>
            {str(p, 'subtitle') && <small>{str(p, 'subtitle')}</small>}
            {num(p, 'price_sar', -1) >= 0 && (
              <div className="p-card-foot"><b>{sar(product.price_sar, ctx.lang)}</b><span className="p-add" aria-hidden="true"><PIcon name="plus" size={18} stroke={2.5} /></span></div>
            )}
          </div>
        </button>
      );
    }
    case 'ListItem':
      return (
        <button type="button" className="p-listitem" onClick={act} disabled={!c.action}
          style={str(p, 'spacing') in SPACING ? {padding: SPACING[str(p, 'spacing') as keyof typeof SPACING]} : undefined}>
          <span className="p-li-icon"><PIcon name={ctx.screenTemplate === 'checkout' ? 'bike' : iconForScreen(c.id, str(p, 'title'))} size={20} /></span>
          <div><strong>{str(p, 'title')}</strong>{str(p, 'subtitle') && <span>{str(p, 'subtitle')}</span>}</div>
          {c.action && <PIcon name="chevron" size={18} />}
        </button>
      );
    case 'EmptyState':
      return <Empty ctx={ctx} label={str(p, 'label', UI[ctx.lang].empty)} />;
    case 'PrimaryButton': {
      const size = oneOf(str(p, 'size', 'md'), ['sm', 'md', 'lg'] as const, 'md');
      return <button type="button" className={`p-button p-button-${size}`} style={look(p)} onClick={act}>{str(p, 'label')}</button>;
    }
    case 'TextField':
      return <Field ctx={ctx} p={p} />;
    case 'OTPInput':
      return <OtpBoxes ctx={ctx} length={Math.min(8, Math.max(4, num(p, 'length', 4)))} />;
    case 'SearchBar':
      return (
        <label className="p-searchbox" style={look(p)}>
          <PIcon name="search" size={20} />
          <input className="p-search" type="search" placeholder={str(p, 'placeholder', UI[ctx.lang].search)} dir="auto" />
        </label>
      );
    case 'Toggle':
      return <OptionToggle ctx={ctx} label={str(p, 'label')} />;
    case 'QuantityStepper': {
      const min = Math.max(1, num(p, 'min', 1));
      return <QuantityControl ctx={ctx} min={min} max={Math.max(min, num(p, 'max', 10))} label={UI[ctx.lang].qty} />;
    }
    case 'CartSummary':
      return <Cart ctx={ctx} />;
    case 'PaymentSheet':
      return <Payment ctx={ctx} methods={strList(p, 'methods')} />;
    case 'OrderStatusTimeline': {
      const steps = strList(p, 'steps');
      return <Timeline ctx={ctx} steps={steps.length ? steps : [...UI[ctx.lang].steps]} />;
    }
    default: {
      const unknown: never = c.type;
      return <div className="p-unsupported">Unsupported component: {String(unknown)}</div>;
    }
  }
}

export const SUPPORTED_TYPES: readonly ComponentType[] = [
  'AppBar', 'BottomTabs', 'TabBar', 'Banner', 'Text', 'Image', 'ProductGrid', 'ProductCard', 'ListItem',
  'EmptyState', 'PrimaryButton', 'TextField', 'OTPInput', 'SearchBar', 'Toggle', 'QuantityStepper',
  'CartSummary', 'PaymentSheet', 'OrderStatusTimeline',
];

export function RenderComponent({component, ctx}: {component: Component; ctx: RenderContext}) {
  const selected = ctx.selectedId === component.id;
  return (
    <div
      data-id={component.id}
      data-type={component.type}
      className={`p-node${ctx.editMode ? ' is-editable' : ''}${selected ? ' is-selected' : ''}`}
      onClickCapture={ctx.editMode ? e => { e.preventDefault(); e.stopPropagation(); ctx.onSelect(component.id); } : undefined}
    >
      {body(component, ctx)}
    </div>
  );
}
