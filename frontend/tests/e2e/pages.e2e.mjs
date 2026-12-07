// Platform pages on a real session (backend running, no LLM provider): projects, preview, editor,
// versions, settings, proposal, company sign-in, login. Each page reads the API; nothing is invented.
import {API, BASE, scenario, sleep} from './cdp.mjs';

await scenario('platform pages', 9338, async (b, expect) => {
  await b.goto(BASE + '/');
  await b.evaluate(`localStorage.clear()`);
  // pages without a project say so
  await b.goto(BASE + '/app-preview');
  await b.waitFor(`document.querySelector('.mk-empty')`);
  expect(await b.evaluate(`!!document.querySelector('.mk-empty a[href="/workspace"]')`), 'no project open: preview points to AI chat');

  // create a project in the workspace (the real fixture session)
  await b.goto(BASE + '/workspace');
  await b.click('[data-action=fixture]');
  await b.waitFor(`document.querySelector('.edit-toggle input')`, 4000).catch(async () => {
    await b.click('[data-action=fixture]');
    await b.waitFor(`document.querySelector('.edit-toggle input')`);
  });
  const id = await b.evaluate(`localStorage.getItem('mudrik.currentProject')`);
  expect(!!id, 'workspace remembers the new project');

  // projects
  await b.goto(BASE + '/projects');
  await b.waitFor(`document.querySelector('.mk-project h2')?.textContent === 'Bunn'`);
  expect(await b.evaluate(`document.querySelector('.mk-project[data-current=true] .mk-badge')?.textContent`) === 'قيد التصميم', 'project card shows the live state (editing = in design)');

  // preview
  await b.goto(BASE + '/app-preview');
  await b.waitFor(`document.querySelector('.mk-device iframe')?.contentDocument?.querySelector('[data-id=c_login_btn]')`);
  expect(await b.evaluate(`document.querySelectorAll('.mk-side-cards .mk-chips')[0].children.length`) === 9, 'preview lists the 9 screens of the spec');
  await b.click('.mk-segment button:nth-child(2)'); await sleep(300);
  expect(await b.evaluate(`!!document.querySelector('.mk-device-tablet')`), 'tablet frame');

  // editor: select from the list, edit a colour through the existing panel
  await b.goto(BASE + '/editor');
  await b.waitFor(`document.querySelector('.mk-el')`);
  await b.evaluate(`[...document.querySelectorAll('.mk-el')].find(e => e.querySelector('small')?.textContent === 'PrimaryButton').click()`);
  await sleep(300);
  expect(await b.evaluate(`document.querySelector('.edit-selected code')?.textContent`) === 'c_login_btn', 'choosing in the element list selects it in the edit panel');
  await b.evaluate(`(() => { const el = document.querySelector('.edit-props [data-prop=color]').closest('label').querySelector('input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '#7A4E2D');
    el.dispatchEvent(new Event('input', {bubbles: true})); })()`);
  await sleep(200);
  await b.click('.edit-props [data-action=apply]');
  const frame = `document.querySelector('.mk-device iframe').contentDocument`;
  await b.waitFor(`getComputedStyle(${frame}.querySelector('[data-id=c_login_btn] button')).backgroundColor === 'rgb(122, 78, 45)'`);
  expect(true, 'edit from the editor page re-renders the prototype');

  // versions: v2 is current; restore v1 adds v3
  await b.goto(BASE + '/versions');
  await b.waitFor(`document.querySelectorAll('.mk-timeline li').length === 2`);
  expect(await b.evaluate(`document.querySelector('.mk-timeline li .mk-type-cosmetic') !== null`), 'v2 is labelled cosmetic');
  await b.evaluate(`[...document.querySelectorAll('.mk-timeline li')].find(li => li.textContent.includes('v1')).querySelector('.mk-btn').click()`);
  await b.waitFor(`document.querySelectorAll('.mk-timeline li').length === 3`);
  const r = await fetch(`${API}/sessions/${id}/versions`).then(r => r.json());
  expect(r.latest === 3 && r.versions[2].restored_from === 1, 'restore v1 is saved by the API as v3');

  // settings
  await b.goto(BASE + '/settings');
  await b.waitFor(`[...document.querySelectorAll('.mk-badge')].some(x => x.textContent.includes('متصل'))`);
  expect(true, 'settings shows the live server status');

  // proposal: real spec + scope report; sending is behind the review checkbox (full flow in proposal.e2e.mjs)
  await b.goto(BASE + '/proposal');
  await b.waitFor(`document.querySelector('.mk-big')`);
  const cols = await b.evaluate(`[...document.querySelectorAll('.mk-feature-col')].map(c => c.querySelectorAll('.mk-flist li').length)`);
  expect(cols.join() === '12,1,0', 'features grouped included / needs review / out of scope: ' + cols.join());
  expect(await b.evaluate(`document.querySelector('.mk-big').textContent.includes('26,752')`), 'estimate comes from the scope API');
  expect(await b.evaluate(`!document.querySelector('.mk-submit input').disabled && document.querySelector('.mk-submit .mk-btn-primary').disabled`), 'review checkbox enabled, send disabled until it is ticked');
  expect(await b.evaluate(`document.querySelector('.mk-track li[data-status=now] strong')?.textContent`) === 'التعديلات', 'progress tracker: editing = edits stage');

  // company: studio data needs sign-in, so the dashboard shows the sign-in form and no inbox
  await b.evaluate(`localStorage.removeItem('mudrik.studio')`);
  await b.goto(BASE + '/company');
  await b.waitFor(`document.querySelector('.mk-login-card input[type=password]')`);
  expect(await b.evaluate(`!document.querySelector('.mk-inbox')`), 'no inbox before the studio signs in');

  // login: clients need no account (nothing is sent); a wrong studio password is refused by the API
  await b.goto(BASE + '/login');
  await b.waitFor(`document.querySelector('.mk-login-card form')`);
  await b.click('.mk-login-card form button[type=submit]'); await sleep(200);
  expect(await b.evaluate(`document.querySelector('.mk-login-warn')?.textContent.includes('لا يحتاجون') && location.pathname === '/login'`), 'client sign-in says no account is needed and stays on the page');
  expect(await b.evaluate(`document.querySelector('[data-action=guest]').getAttribute('href')`) === '/projects', 'demo visitor opens My projects');
  await b.click('.mk-login-role button:nth-child(2)'); await sleep(200);
  await b.fill('.mk-login-card input[type=email]', 'studio@demo.sa');
  await b.fill('.mk-login-card input[type=password]', 'wrong-password');
  await b.click('.mk-login-card form button[type=submit]');
  await b.waitFor(`document.querySelector('.mk-login-warn')?.textContent.length > 0`);
  expect(await b.evaluate(`location.pathname === '/login' && !localStorage.getItem('mudrik.studio')`), 'a wrong studio password is refused');
});
