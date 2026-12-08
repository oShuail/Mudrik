// 4.2 "I don't like it": the client picks a part (colours, layout, navigation), then a direction; the phone shows
// it before anything is saved; "put the old look back" restores it; "keep" saves a new version.
// Needs the backend (E2E_API_URL); no LLM provider (the classifier builds itself; the directions are presets).
import {BASE, fixtureProject, newClient, scenario, signInBrowser, sleep} from './cdp.mjs';

await scenario("I don't like it: look directions", 9346, async (b, expect) => {
  const frame = `document.querySelector('iframe.phone').contentDocument`;
  const btnColor = () => b.evaluate(`getComputedStyle(${frame}.querySelector('[data-id=c_login_btn] button')).backgroundColor`);
  const lastBot = `[...document.querySelectorAll('.mk-ws-log li[data-who=bot]')].pop()`;
  const chips = () => b.evaluate(`[...${lastBot}.querySelectorAll('[data-action=choice]')].map(x => x.textContent)`);
  const say = async text => {
    const n = await b.evaluate(`document.querySelectorAll('.mk-ws-log li[data-who=bot]').length`);
    await b.fill('.mk-composer input', text); await b.click('.mk-composer [data-action=send-chat]');
    await b.waitFor(`document.querySelectorAll('.mk-ws-log li[data-who=bot]').length > ${n}`, 10000);
  };
  const tap = async text => {
    const n = await b.evaluate(`document.querySelectorAll('.mk-ws-log li[data-who=bot]').length`);
    await b.evaluate(`[...${lastBot}.querySelectorAll('[data-action=choice]')].find(x => x.textContent === ${JSON.stringify(text)}).click()`);
    await b.waitFor(`document.querySelectorAll('.mk-ws-log li[data-who=bot]').length > ${n}`, 10000);
  };

  const account = await newClient();
  await signInBrowser(b, account, (await fixtureProject(account.token)).id);
  await b.goto(BASE + '/workspace');
  await b.waitFor(`${frame}?.querySelector('[data-id=c_login_btn] button')`, 10000);
  const original = await btnColor();

  await say('مو عاجبني');
  expect((await chips()).join('|') === 'الألوان والخطوط|الترتيب والكثافة|التنقل|إلغاء', 'asks which part: ' + (await chips()).join('|'));
  await tap('الألوان والخطوط');
  const looks = await chips();
  expect(looks.length === 5 && looks.slice(-2).join('|') === 'رجوع|إلغاء', 'three colour directions, back and cancel: ' + looks.join('|'));
  expect(await b.evaluate(`${lastBot}.querySelectorAll('[data-action=choice] .mk-swatch').length`) === 3, 'each colour direction shows its swatch');

  await tap(looks[0]);
  await b.waitFor(`!!document.querySelector('[data-section=style-card]')`, 8000);
  await b.waitFor(`getComputedStyle(${frame}.querySelector('[data-id=c_login_btn] button')).backgroundColor !== ${JSON.stringify(original)}`, 4000);
  expect(true, 'the phone shows the picked direction before it is saved');
  expect((await b.evaluate(`document.querySelector('[data-section=style-card] h3').textContent`)) === looks[0], 'the card names the direction');
  expect(!(await b.evaluate(`!!document.querySelector('.mk-composer input')`)), 'the chat waits for the decision');

  await b.click('[data-action=style-cancel]');
  await b.waitFor(`!document.querySelector('[data-section=style-card]')`, 8000);
  await b.waitFor(`getComputedStyle(${frame}.querySelector('[data-id=c_login_btn] button')).backgroundColor === ${JSON.stringify(original)}`, 4000);
  expect(true, '"put the old look back" restores it');

  await say('مو عاجبني'); await tap('التنقل');
  const navs = await chips();
  expect(navs.length === 4 && !navs.includes('شريط تبويبات تحت'), 'navigation offers the two other ways, not the current one: ' + navs.join('|'));
  await tap('شريط تبويبات فوق');
  await b.waitFor(`!!${frame}.querySelector('.p-tabs-top') || !!document.querySelector('[data-section=style-card]')`, 8000);
  await b.click('[data-action=style-confirm]');
  await b.waitFor(`!document.querySelector('[data-section=style-card]') && !!document.querySelector('.edit-versions li[data-version="2"]')`, 8000);
  expect(await b.evaluate(`document.querySelector('.edit-versions li[data-version="2"]').dataset.type`) === 'style', 'keeping it saves version 2 as a style change');
  expect(!!(await b.evaluate(`!!document.querySelector('.mk-composer input')`)), 'the chat is open again');
  await sleep(200);
});
