// Platform design: landing page, language/direction toggle, sidebar links, collapsible sidebar, identity separation.
import {BASE, fixtureProject, newClient, scenario, signInBrowser, sleep} from './cdp.mjs';

await scenario('landing and platform shell', 9339, async (b, expect) => {
  const account = await newClient();
  await signInBrowser(b, account, (await fixtureProject(account.token)).id);  // a project, so the workspace shows a prototype
  await b.goto(BASE + '/');
  expect(await b.evaluate(`document.querySelector('.mk-hero h1')?.textContent.includes('قبل أن تبدأ التنفيذ')`), 'landing hero in Arabic, for companies');
  expect(await b.evaluate(`document.documentElement.dir`) === 'rtl', 'Arabic page is RTL');
  expect(await b.evaluate(`[...document.querySelectorAll('.mk-hero-cta a')].some(a => a.getAttribute('href') === '/register-company')`), 'hero CTA opens company registration');
  expect(await b.evaluate(`getComputedStyle(document.querySelector('.mk-hero-cta .mk-btn-primary')).color`) === 'rgb(255, 255, 255)', 'primary button text is white');
  const bg = await b.evaluate(`getComputedStyle(document.querySelector('.mk')).getPropertyValue('--mk-bg').trim()`);
  expect(bg.toUpperCase() === '#E8DFD0', 'platform background token is #E8DFD0 (linen)');
  await b.click('.mk-landing-actions .mk-chip'); await sleep(300);
  expect(await b.evaluate(`document.documentElement.dir === 'ltr' && document.querySelector('.mk-hero h1').textContent.startsWith('Your clients see')`), 'English toggle switches to LTR');
  await b.goto(BASE + '/workspace');
  expect(await b.evaluate(`document.documentElement.dir`) === 'ltr', 'language choice is kept across pages');
  // the client stage: no sidebar, a top bar with the steps, projects and language
  expect(await b.evaluate(`document.querySelector('.mk-shell').dataset.stage === 'true' && !document.querySelector('.mk-nav')`), 'client pages are the stage (no sidebar)');
  expect(await b.evaluate(`!!document.querySelector('.mk-stage-top .mk-stage-tool[href="/projects"]')`), 'the stage top bar links to My projects');
  await b.click('[data-action=toggle-lang]'); await sleep(300);
  expect(await b.evaluate(`document.documentElement.dir === 'rtl'`), 'the stage language toggle switches back to Arabic');
  // sidebar (settings keeps the platform shell)
  await b.goto(BASE + '/settings');
  await b.waitFor(`document.querySelector('.mk-nav-item[aria-current=page]')`);
  expect(await b.evaluate(`document.querySelector('.mk-nav-item[aria-current=page]')?.getAttribute('href') === '/settings'`), 'current page is marked in the sidebar');
  expect(await b.evaluate(`[...document.querySelectorAll('.mk-nav .mk-nav-item')].every(el => el.tagName === 'A' && el.getAttribute('href'))`), 'every sidebar item opens a real page');
  const before = await b.evaluate(`document.querySelector('.mk-shell').dataset.collapsed`);
  await b.click('.mk-collapse'); await sleep(400);
  expect(await b.evaluate(`document.querySelector('.mk-shell').dataset.collapsed`) !== before, 'sidebar collapses and expands');
  await b.goto(BASE + '/workspace');
  // identity separation: the prototype keeps the client's own theme
  const frame = `document.querySelector('iframe.phone').contentDocument`;
  await b.waitFor(`${frame}?.querySelector('.p-root')`);
  const protoBg = await b.evaluate(`getComputedStyle(${frame}.querySelector('.p-root')).backgroundColor`);
  expect(protoBg !== 'rgb(232, 223, 208)', `prototype keeps its own background (${protoBg})`);
  expect(await b.evaluate(`!${frame}.querySelector('.mk')`), 'no platform styles inside the prototype');
});
