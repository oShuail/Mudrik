// Real estate (design offices), in the browser: an office applies and a Mudrik admin accepts it; a client
// switches the AI chat to "villa", picks the office and starts a brief; the first message gives the board
// (the hand-worked Al Narjis numbers) and the preview; "add a bedroom" shows the impact card and applies
// only after confirming; the client sends; the office approves; the client sees the approval stamp and
// the PDF page renders the preview. Needs the Mudrik admin of platform.e2e.mjs (see README.md).
import {BASE, api, newClient, scenario, sleep} from './cdp.mjs';

const MUDRIK_EMAIL = process.env.E2E_MUDRIK_EMAIL ?? 'admin@mudrik.test';
const MUDRIK_PASSWORD = process.env.E2E_MUDRIK_PASSWORD ?? 'e2e-mudrik-pass';
const tag = Date.now().toString(36);
const SLUG = `villa-office-${tag}`, EMAIL = `office-${tag}@villa.test`;
const MESSAGE = 'عندي أرض 600 م² في النرجس، 20 في 30، على شارع 20. أبي فلة لعائلتي، سبعة أشخاص، مجلس رجال ونساء، والميزانية حدود مليونين و200 ألف.';

await scenario('real estate: brief, impact card, office approval, PDF', 9346, async (b, expect) => {
  const applied = await api('/companies/apply', {method: 'POST', body: {company_name: `Villa Office ${tag}`, slug: SLUG,
    sector: 'real_estate', admin_name: 'Engineer', admin_email: EMAIL, password: 'villa-office-pass'}});
  expect(applied.status === 201, 'a design office can apply (one sector: real estate)');
  const admin = (await api('/auth/login', {method: 'POST', body: {email: MUDRIK_EMAIL, password: MUDRIK_PASSWORD}})).body;
  await api(`/admin/companies/${SLUG}/decision`, {method: 'POST', token: admin.token, body: {decision: 'approve'}});
  const office = applied.body.token;
  await api('/company/settings', {method: 'POST', token: office, body: {design_fee: {method: 'percent_of_build', rate: 3}, services: ''}});

  const client = await newClient();
  await b.goto(BASE + '/login');
  await b.evaluate(`localStorage.clear(); localStorage.setItem('mudrik.auth', ${JSON.stringify(JSON.stringify({token: client.token, user: client.user}))})`);
  await b.goto(BASE + '/workspace');
  await b.waitFor(`document.querySelector('[data-section=sector-switch] [data-sector=real_estate]')`, 15000);
  for (let i = 0; i < 20 && !(await b.evaluate(`!!document.querySelector('[data-action=new-brief]')`)); i++) {
    await b.click('[data-section=sector-switch] [data-sector=real_estate]'); await sleep(300);
  }
  expect(true, 'the AI chat has an App | Villa switch');
  await b.waitFor(`[...document.querySelectorAll('[data-action=studio] option')].some(o => o.value === '${SLUG}')`, 15000);
  expect(!(await b.evaluate(`[...document.querySelectorAll('[data-action=studio] option')].some(o => o.value === 'e2e-studio')`)), 'the villa side lists design offices only');
  await b.fill('[data-action=studio]', SLUG);
  await b.click('[data-action=new-brief]');
  await b.waitFor(`location.pathname === '/brief' && document.querySelector('[data-action=send-brief]')`, 15000);
  expect(true, 'a new villa brief opens');
  await b.fill('.mk-composer textarea', MESSAGE);
  await b.click('[data-action=send-brief]');
  await b.waitFor(`document.querySelector('[data-section=needs-board]')`, 15000);
  const required = await b.evaluate(`document.querySelector('[data-cell=required] dd').textContent`);
  expect(required.includes('522.3') && required.includes('936'), `the board shows 522.3 needed of 936 allowed (${required.trim()})`);
  expect(await b.evaluate(`document.querySelectorAll('.mk-iso-svg [data-block]').length`) >= 6, 'the preview draws zone blocks');
  expect(await b.evaluate(`document.querySelector('[data-preview-status]').dataset.previewStatus`) === 'draft', 'the preview is a draft');
  expect(await b.evaluate(`document.querySelector('[data-cell=cost] dd').textContent.includes('2,141,430')`), 'the cost range is the hand-worked one');

  await b.fill('.mk-composer textarea', 'زيد غرفة نوم');
  await b.click('[data-action=send-brief]');
  await b.waitFor(`document.querySelector('[data-section=impact]')`, 15000);
  expect((await b.evaluate(`document.querySelector('[data-cell=required] dd').textContent`)).includes('522.3'), 'nothing changes before the client confirms');
  await b.click('[data-action=confirm-impact]');
  await b.waitFor(`document.querySelector('[data-cell=required] dd').textContent.includes('548.2')`, 15000);
  expect(true, 'after confirming, the new bedroom is in the brief (548.2 m2)');

  await b.click('[data-action=reviewed]');
  await b.click('[data-action=send-office]');
  await b.waitFor(`document.querySelector('[data-action=confirm-send]')`);
  await b.click('[data-action=confirm-send]');
  await b.waitFor(`document.querySelector('[data-preview-status=sent]')`, 15000);
  expect(true, 'sent to the office: the brief is locked');

  const inbox = (await api('/company/submissions', {token: office})).body;
  const row = inbox.find(r => r.sector === 'real_estate');
  expect(row && row.estimate.total_m2 === 548.2, 'the brief is in the office inbox with its area');
  await api(`/company/submissions/${row.id}/decision`, {method: 'POST', token: office, body: {decision: 'approve'}});
  await b.goto(BASE + location_brief(await b.evaluate('location.search')));
  await b.waitFor(`document.querySelector('[data-stamp]')`, 15000);
  expect((await b.evaluate(`document.querySelector('[data-stamp]').textContent`)).includes(`Villa Office ${tag}`), 'the approval stamp names the office');

  const id = new URLSearchParams(await b.evaluate('location.search')).get('id');
  await b.evaluate(`window.print = () => {}`);
  await b.goto(BASE + `/brief/print?id=${id}`);
  await b.evaluate(`window.print = () => {}`);
  await b.waitFor(`document.querySelector('.mk-print .mk-iso-svg') && document.querySelector('.mk-board-sources[open]')`, 15000);
  expect(true, 'the PDF page has the preview and every source line open');
});

function location_brief(search) { return '/brief' + search; }
