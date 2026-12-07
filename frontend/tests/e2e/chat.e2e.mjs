// 3.3 UI path with NO LLM provider: explicit not_configured, no invented prototype.
// This is not the live 3.3 acceptance (that is scripts/chat_to_spec_gold.py with a real key).
import {BASE, STUDIO, newClient, scenario, signInBrowser, sleep} from './cdp.mjs';

await scenario('chat without a provider', 9345, async (b, expect) => {
  await signInBrowser(b, await newClient());
  await b.goto(BASE + '/workspace');
  await b.waitFor(`document.querySelector('[data-action=studio] option[value="${STUDIO}"]')`);
  await b.fill('[data-action=studio]', STUDIO);
  // the chat box appears once the new-chat session exists; retry the click once if it landed before hydration
  await b.click('[data-action=new-chat]');
  await b.waitFor(`document.querySelector('.mk-composer input')`, 4000).catch(async () => {
    await b.click('[data-action=new-chat]');
    await b.waitFor(`document.querySelector('.mk-composer input')`);
  });
  await b.fill('.mk-composer input', 'ابي تطبيق لكوفي يطلبون ويستلمون من الفرع');
  await b.click('.mk-composer [data-action=send-chat]'); await sleep(800);
  const status = await b.evaluate(`document.querySelector('[role=status]').textContent`);
  expect(status.includes('not_configured'), 'explicit not_configured: ' + status.slice(0, 100));
  expect(!(await b.evaluate(`!!document.querySelector('.edit-panel')`)), 'no prototype is shown');
});
