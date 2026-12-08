// Platform pages on a real session (backend running, no LLM provider): projects, preview, editor,
// versions, settings, proposal, company sign-in, login. Each page reads the API; nothing is invented.
import {API, BASE, STUDIO, fixtureProject, newClient, scenario, signInBrowser, sleep} from './cdp.mjs';

await scenario('platform pages', 9338, async (b, expect) => {
  // signed out: client pages ask for sign-in and show no data
  await b.goto(BASE + '/');
  await b.evaluate(`localStorage.clear()`);
  await b.goto(BASE + '/projects');
  await b.waitFor(`document.querySelector('[data-gate=signin]')`);
  expect(await b.evaluate(`!document.querySelector('.mk-project') && !!document.querySelector('[data-gate=signin] a[href^="/signup"]')`), 'signed out: My projects asks to sign in or sign up');

  // sign up through the page
  await b.goto(BASE + '/signup?next=/projects');
  await b.waitFor(`document.querySelector('.mk-login-card input[name=name]')`);
  const email = `page-${Date.now()}@client.test`;
  await b.fill('.mk-login-card input[name=name]', 'Page Test');
  await b.fill('.mk-login-card input[type=email]', email);
  await b.fill('.mk-login-card input[type=password]', 'page-test-pass');
  await b.click('.mk-login-card form button[type=submit]');
  await b.waitFor(`location.pathname === '/projects' && !!document.querySelector('.mk-empty')`);
  expect(await b.evaluate(`JSON.parse(localStorage.getItem('mudrik.auth')).user.email`) === email, 'sign-up signs in and returns to My projects');
  const account = JSON.parse(await b.evaluate(`localStorage.getItem('mudrik.auth')`));

  // pages without a project say so
  await b.goto(BASE + '/app-preview');
  await b.waitFor(`document.querySelector('.mk-empty')`);
  expect(await b.evaluate(`!!document.querySelector('.mk-empty a[href="/workspace"]')`), 'no project open: preview points to AI chat');

  // a project of this account (test-only fixture endpoint), opened in the workspace
  const id = (await fixtureProject(account.token)).id;
  await b.evaluate(`localStorage.setItem('mudrik.currentProject', ${JSON.stringify(id)})`);
  await b.goto(BASE + '/workspace');
  await b.waitFor(`document.querySelector('.edit-toggle input')`);
  expect(await b.evaluate(`document.querySelector('.mk-ws-meta small')?.textContent.length > 0`), 'workspace shows the project and its studio');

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
  const r = await fetch(`${API}/sessions/${id}/versions`, {headers: {Authorization: `Bearer ${account.token}`}}).then(r => r.json());
  expect((await fetch(`${API}/sessions/${id}/versions`)).status === 401, 'the API refuses the project without a token');
  expect(r.latest === 3 && r.versions[2].restored_from === 1, 'restore v1 is saved by the API as v3');

  // settings
  await b.goto(BASE + '/settings');
  await b.waitFor(`[...document.querySelectorAll('.mk-badge')].some(x => x.textContent.includes('متصل'))`);
  expect(true, 'settings shows the live server status');

  // proposal: real spec + scope report; sending is behind the review checkbox (full flow in proposal.e2e.mjs)
  await b.goto(BASE + '/proposal');
  await b.waitFor(`document.querySelector('.mk-big')`);
  const cols = await b.evaluate(`['approved', 'review', 'closed'].map(t => document.querySelectorAll('.mk-features-group[data-tone=' + t + '] li').length)`);
  expect(cols.join() === '12,1,0', 'features grouped included / needs review / out of scope (empty groups hidden): ' + cols.join());
  expect(await b.evaluate(`document.querySelector('.mk-big').textContent.includes('26,752')`), 'estimate comes from the scope API');
  expect(await b.evaluate(`!document.querySelector('.mk-submit input').disabled && document.querySelector('.mk-submit .mk-btn-primary').disabled`), 'review checkbox enabled, send disabled until it is ticked');
  expect(await b.evaluate(`document.querySelector('[data-section=next-step] li[data-status=now] .mk-guide-label')?.textContent`) === 'جرّب وعدّل', 'next-step bar: editing = "try and edit" stage');
  expect(await b.evaluate(`!!document.querySelector('[data-section=next-step] [data-action=next-step]')`), 'next-step bar offers the one next action');

  // company: a client account sees the studio-only message, never the inbox
  await b.goto(BASE + '/company');
  await b.waitFor(`document.querySelector('[data-gate=studio]')`);
  expect(await b.evaluate(`!document.querySelector('.mk-inbox')`), 'client account: no studio inbox');

  // sign in: a wrong password is refused by the API
  await b.evaluate(`localStorage.clear()`);
  await b.goto(BASE + '/login');
  await b.waitFor(`document.querySelector('.mk-login-card form')`);
  await b.fill('.mk-login-card input[type=email]', email);
  await b.fill('.mk-login-card input[type=password]', 'wrong-password');
  await b.click('.mk-login-card form button[type=submit]');
  await b.waitFor(`document.querySelector('.mk-login-warn')?.textContent.length > 0`);
  expect(await b.evaluate(`location.pathname === '/login' && !localStorage.getItem('mudrik.auth')`), 'a wrong password is refused');
  await b.fill('.mk-login-card input[type=password]', 'page-test-pass');
  await b.click('.mk-login-card form button[type=submit]');
  await b.waitFor(`location.pathname === '/projects' && !!document.querySelector('.mk-project')`);
  expect(await b.evaluate(`document.querySelector('.mk-project h2').textContent`) === 'Bunn', 'signing in again shows the same project from the account');
});
