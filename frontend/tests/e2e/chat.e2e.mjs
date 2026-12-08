// 3.3 UI path with NO LLM provider: explicit not_configured, no invented prototype.
// This is not the live 3.3 acceptance (that is scripts/chat_to_spec_gold.py with a real key).
import {BASE, STUDIO, newClient, scenario, signInBrowser, sleep} from './cdp.mjs';

await scenario('chat without a provider', 9345, async (b, expect) => {
  await signInBrowser(b, await newClient());
  await b.goto(BASE + '/workspace');
  // new project: 1 kind (App is picked by default), 2 the studio card, 3 start
  await b.waitFor(`document.querySelector('[data-action=studio] [data-studio="${STUDIO}"]')`);
  await b.click(`[data-action=studio] [data-studio="${STUDIO}"]`);
  // the chat box appears once the new-chat session exists; retry the click once if it landed before hydration
  await b.click('[data-action=new-chat]');
  await b.waitFor(`document.querySelector('.mk-composer input')`, 4000).catch(async () => {
    await b.click('[data-action=new-chat]');
    await b.waitFor(`document.querySelector('.mk-composer input')`);
  });
  await b.fill('.mk-composer input', 'ابي تطبيق لكوفي يطلبون ويستلمون من الفرع');
  await b.click('.mk-composer [data-action=send-chat]');
  await b.waitFor(`!!document.querySelector('.mk-ws-log li[data-who=bot][data-route=not_configured]')`, 8000);
  const said = await b.evaluate(`[...document.querySelectorAll('.mk-ws-log li[data-who=bot] p')].pop().textContent`);
  expect(/[\u0600-\u06ff]/.test(said), 'explicit not configured, in the client\'s language: ' + said.slice(0, 100));
  expect(!(await b.evaluate(`!!document.querySelector('.edit-panel')`)), 'no prototype is shown');
  // the chat comes back after a reload
  await b.goto(BASE + '/workspace');
  await b.waitFor(`document.querySelectorAll('.mk-ws-log li').length >= 2`, 8000);
  expect(await b.evaluate(`document.querySelector('.mk-ws-log li[data-who=you] p').textContent`) === 'ابي تطبيق لكوفي يطلبون ويستلمون من الفرع',
    'the conversation is still there after a reload');
});
