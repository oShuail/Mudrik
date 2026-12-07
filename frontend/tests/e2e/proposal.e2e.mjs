// 6.1 + 6.2 end to end (backend running, no LLM): the client sends the proposal behind the lock warning,
// the API refuses edits, the client withdraws and sends again, the studio signs in, opens the proposal
// (review starts), requests changes with a pinned comment, and the client sees it and reopens editing.
import {API, BASE, scenario, sleep} from './cdp.mjs';

await scenario('proposal and studio review', 9339, async (b, expect) => {
  const s = await (await fetch(API + '/sessions', {method: 'POST'})).json();
  await b.goto(BASE + '/');
  await b.evaluate(`localStorage.clear(); localStorage.setItem('mudrik.currentProject', ${JSON.stringify(s.id)});
    localStorage.setItem('mudrik.projects', JSON.stringify([{id: ${JSON.stringify(s.id)}, created_at: new Date().toISOString()}]))`);

  // ---- 6.1 client: review checkbox, lock warning, send ----
  await b.goto(BASE + '/proposal');
  await b.waitFor(`document.querySelector('.mk-submit input[type=checkbox]')`);
  const sendBtn = `document.querySelector('.mk-submit .mk-btn-primary')`;
  expect(await b.evaluate(`${sendBtn}.disabled`), 'send stays disabled until the review box is ticked');
  await b.click('.mk-submit input[type=checkbox]'); await sleep(200);
  expect(!(await b.evaluate(`${sendBtn}.disabled`)), 'ticking the box enables send');
  await b.evaluate(`${sendBtn}.click()`);
  await b.waitFor(`document.querySelector('[role=alertdialog]')`);
  expect(true, 'the lock warning dialog opens before anything is sent');
  expect((await (await fetch(`${API}/sessions/${s.id}`)).json()).state === 'editing', 'nothing is sent while the warning is open');
  await b.click('[role=alertdialog] .mk-btn-primary');
  await b.waitFor(`document.querySelector('.mk-banner-submitted')`);
  expect((await (await fetch(`${API}/sessions/${s.id}`)).json()).state === 'submitted', 'the API moved the session to submitted');
  const edit = await fetch(`${API}/sessions/${s.id}/messages`, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({text: 'make it red'})});
  expect(edit.status === 409, 'the API refuses edits to the locked version (409)');

  // ---- withdraw before review, then send again ----
  await b.clickText('.mk-submit button', await b.evaluate(`[...document.querySelectorAll('.mk-submit button')].pop().textContent.trim()`));
  await b.waitFor(`document.querySelector('.mk-banner-withdrawn')`);
  expect((await (await fetch(`${API}/sessions/${s.id}`)).json()).state === 'editing', 'withdraw before review returns to editing');
  await b.click('.mk-submit input[type=checkbox]'); await sleep(200);
  await b.evaluate(`${sendBtn}.click()`);
  await b.click('[role=alertdialog] .mk-btn-primary');
  await b.waitFor(`document.querySelector('.mk-banner-submitted')`);

  // ---- 6.2 studio: sign in, inbox, open (review starts), request changes with a pinned comment ----
  await b.evaluate(`localStorage.removeItem('mudrik.studio')`);
  await b.goto(BASE + '/company');
  await b.waitFor(`document.querySelector('.mk-login-card input[type=password]')`);
  expect(true, 'the studio dashboard asks for sign-in first');
  await b.fill('.mk-login-card input[type=email]', 'studio@demo.sa');
  await b.fill('.mk-login-card input[type=password]', 'mudrik-demo');
  await b.click('.mk-login-card button[type=submit]');
  await b.waitFor(`document.querySelector('.mk-row-btn')`);
  expect(await b.evaluate(`[...document.querySelectorAll('.mk-row-btn')].some(r => r.textContent.includes('Bunn'))`), 'the sent proposal is in the inbox');
  await b.evaluate(`[...document.querySelectorAll('.mk-row-btn')].find(r => r.textContent.includes('Bunn')).click()`);
  await b.waitFor(`document.querySelector('.mk-decision form')`);
  expect((await (await fetch(`${API}/sessions/${s.id}`)).json()).state === 'in_review', 'opening the proposal starts the review');
  const withdraw = await fetch(`${API}/sessions/${s.id}/withdraw`, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({expected_version: s.spec.spec_version})});
  expect(withdraw.status === 409, 'the client can no longer withdraw once the review started');
  await b.click('.mk-decision .mk-segment button:nth-child(2)');
  await b.waitFor(`document.querySelector('.mk-decision .mk-rates button')`);
  await b.click('.mk-decision .mk-rates button');
  await b.waitFor(`document.querySelector('.mk-comment-row input')`);
  await b.fill('.mk-comment-row input', 'Show prices on this screen');
  await b.click('.mk-decision button[type=submit]');
  await b.waitFor(`document.querySelector('.mk-decision .mk-comments li')`);
  expect((await (await fetch(`${API}/sessions/${s.id}`)).json()).state === 'changes_requested', 'request changes reaches the session');

  // ---- client sees the pinned comment and reopens editing ----
  await b.goto(BASE + '/proposal');
  await b.waitFor(`document.querySelector('.mk-banner-changes_requested .mk-comments li')`);
  expect(await b.evaluate(`document.querySelector('.mk-banner .mk-comments li').textContent.includes('Show prices on this screen')`), 'the client sees the pinned comment');
  await b.click('.mk-banner .mk-btn-primary');
  await sleep(800);
  expect((await (await fetch(`${API}/sessions/${s.id}`)).json()).state === 'editing', 'the client reopens the project for edits');
});
