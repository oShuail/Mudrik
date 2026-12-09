// Mudrik platform flow: a company registers itself (one sector: app development or design office), lands on its
// dashboard as "pending" and writes what it builds for the AI chat; clients cannot see it; a Mudrik admin
// opens /admin, reads the application and accepts it; clients can then find it with its summary.
// Needs a Mudrik admin on the e2e database: python -m scripts.create_mudrik_admin --email admin@mudrik.test
// (MUDRIK_NEW_PASSWORD=e2e-mudrik-pass), see README.md.
import {API, BASE, api, newClient, scenario, sleep} from './cdp.mjs';

const MUDRIK_EMAIL = process.env.E2E_MUDRIK_EMAIL ?? 'admin@mudrik.test';
const MUDRIK_PASSWORD = process.env.E2E_MUDRIK_PASSWORD ?? 'e2e-mudrik-pass';
const tag = Date.now().toString(36);
const NAME = `Brew Apps ${tag}`, SLUG = `brew-apps-${tag}`, EMAIL = `owner-${tag}@brew.test`;

await scenario('platform: register, pending, AI context, Mudrik accepts', 9345, async (b, expect) => {
  await b.goto(BASE + '/login');
  await b.waitFor(`document.querySelector('[data-action=register-company]')`);
  expect(true, 'sign-in page links to company registration');
  await b.click('[data-action=register-company]');
  await b.waitFor(`document.querySelector('input[name=company_name]')`);
  expect(!(await b.evaluate(`document.querySelector('input[name=sector][value=real_estate]').disabled`)), 'a design office (real estate) can be picked');
  expect(await b.evaluate(`document.querySelector('input[name=sector][value=app_maker]').checked`), 'app development is picked by default');
  expect(await b.evaluate(`document.querySelectorAll('input[name=sector][type=radio]').length`) === 2, 'one choice only (radio, not checkboxes)');
  // The page is server-rendered first: retry until React has hydrated and handles the input.
  for (let i = 0; i < 20 && !(await b.evaluate(`document.querySelector('input[name=slug]').value`)); i++) {
    await b.fill('input[name=company_name]', ''); await b.fill('input[name=company_name]', NAME);  // a change React sees
  }
  const suggested = await b.evaluate(`document.querySelector('input[name=slug]').value`);
  expect(suggested === SLUG, `company link is suggested from the name (${suggested})`);
  await b.fill('input[name=admin_name]', 'Owner');
  await b.fill('input[name=admin_email]', EMAIL);
  await b.fill('input[name=password]', 'brew-owner-pass');
  await b.fill('textarea[name=description]', 'Coffee shop ordering apps');
  await b.click('.mk-register-card button[type=submit]');
  await b.waitFor(`document.querySelector('[data-section=studio-status][data-tone=pending]')`, 15000);
  expect(true, 'after applying, the company dashboard shows "waiting for review"');

  const studios = async () => (await api('/studios')).body.map(s => s.slug);
  expect(!(await studios()).includes(SLUG), 'clients cannot see a pending company');

  expect(await b.evaluate(`[...document.querySelectorAll('.mk-nav a')].map(x => x.getAttribute('href')).join(' ')`).then(h => ['/company/clients', '/company/works', '/company/ai', '/company/pricing', '/company/link'].every(x => h.includes(x))), 'the company menu has clients, work, AI, pricing and the link');
  await b.goto(BASE + '/company/ai');
  await b.waitFor(`document.querySelector('[data-section=ai-context] textarea[name=summary]')`);
  await b.fill('[data-section=ai-context] textarea[name=summary]', 'We build coffee shop apps like Starbucks');
  await b.fill('[data-section=ai-context] textarea[name=can_do]', 'Apple Pay\nLoyalty tiers');
  await b.fill('[data-section=ai-context] textarea[name=cannot_do]', 'Multi-seller marketplaces');
  await b.click('[data-action=save-context]');
  await sleep(800);
  const token = JSON.parse(await b.evaluate(`localStorage.getItem('mudrik.auth')`)).token;
  const ctx = (await api('/company/context', {token})).body;
  expect(ctx.can_do.join('|') === 'Apple Pay|Loyalty tiers' && ctx.cannot_do[0] === 'Multi-seller marketplaces', 'the AI context is saved one item per line');

  // Mudrik admin
  const login = await api('/auth/login', {method: 'POST', body: {email: MUDRIK_EMAIL, password: MUDRIK_PASSWORD}});
  if (login.status !== 200) throw new Error(`no Mudrik admin ${MUDRIK_EMAIL} on ${API} (see README): ${JSON.stringify(login.body)}`);
  await b.evaluate(`localStorage.clear(); localStorage.setItem('mudrik.auth', ${JSON.stringify(JSON.stringify(login.body))})`);
  await b.goto(BASE + '/company');
  await b.waitFor(`document.querySelector('[data-gate=studio]')`);
  expect(true, 'a Mudrik admin is not a studio account');
  await b.goto(BASE + '/admin');
  await b.waitFor(`document.querySelector('.mk-admin-row[data-company="${SLUG}"]')`, 15000);
  expect(await b.evaluate(`document.querySelector('[data-tab=pending]').getAttribute('aria-pressed')`) === 'true', 'the dashboard opens on the applications waiting for review');
  await b.click(`.mk-admin-row[data-company="${SLUG}"]`);
  await b.waitFor(`document.querySelector('.mk-admin-detail[data-company="${SLUG}"] [data-action=approve-company]')`);
  expect(await b.evaluate(`document.querySelector('.mk-admin-detail').textContent.includes('${EMAIL}')`), 'the application shows the company admin');
  expect(await b.evaluate(`document.querySelector('.mk-admin-detail [data-section=ai-context] textarea[name=summary]').value.includes('Starbucks')`), 'the Mudrik admin sees the company\'s AI context');
  await b.click('[data-action=approve-company]');
  await b.waitFor(`document.querySelector('.mk-admin-detail [data-status=approved]')`);
  expect((await studios()).includes(SLUG), 'once accepted, clients can find the company');
  expect((await api(`/studios/${SLUG}`)).body.summary.includes('Starbucks'), 'clients see the company summary');

  // The company sends its client link; a client opens it signed out, signs in and starts a project with it
  const owner = (await api('/auth/login', {method: 'POST', body: {email: EMAIL, password: 'brew-owner-pass'}})).body;
  await b.evaluate(`localStorage.clear(); localStorage.setItem('mudrik.auth', ${JSON.stringify(JSON.stringify(owner))})`);
  await b.goto(BASE + '/company/link');
  await b.waitFor(`document.querySelector('[data-section=client-link] input')?.value.endsWith('/start/${SLUG}')`);
  expect(true, 'the client link page shows the company link');
  const link = await b.evaluate(`document.querySelector('[data-section=client-link] input').value`);
  await b.evaluate(`localStorage.clear()`);
  await b.goto(link);
  await b.waitFor(`document.querySelector('.mk-start-hero h1')?.textContent.includes('${NAME}')`);
  expect(await b.evaluate(`document.body.textContent.includes('Starbucks')`), 'the link shows the company and its summary');
  const signin = await b.evaluate(`[...document.querySelectorAll('.mk-start-hero a')].map(x => x.getAttribute('href')).find(h => h.startsWith('/login'))`);
  expect(signin === `/login?next=${encodeURIComponent('/start/' + SLUG)}`, 'signed out: sign-in comes back to the same link');
  const client = await newClient();
  await b.goto(BASE + '/login?next=' + encodeURIComponent('/start/' + SLUG));
  await b.waitFor(`document.querySelector('.mk-login-card input[type=password]')`);
  await b.fill('.mk-login-card input[type=email]', client.user.email);
  await b.fill('.mk-login-card input[type=password]', 'e2e-client-pass');
  await b.click('.mk-login-card button[type=submit]');
  await b.waitFor(`location.pathname === '/start/${SLUG}' && document.querySelector('[data-action=start-project]')`, 15000);
  expect(true, 'after sign-in the client is back on the company link');
  await b.click('[data-action=start-project]');
  await b.waitFor(`location.pathname === '/workspace'`, 15000);
  const mine = (await api('/me/sessions', {token: client.token})).body;
  expect(mine.length === 1 && mine[0].studio?.slug === SLUG, 'the new project belongs to the company that sent the link');

  // Pages are gated by role
  await b.evaluate(`localStorage.clear()`);
  await b.goto(BASE + '/admin');
  await b.waitFor(`document.querySelector('[data-gate=signin]')`);
  expect(true, 'the Mudrik dashboard asks for sign-in');
});
