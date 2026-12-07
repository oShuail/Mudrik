# Mudrik public demo: test guide

How to try Mudrik on the live site, on both sides. **Apps:** a client describes an app, gets a clickable prototype, edits it and sends a proposal; the studio reviews and decides. **Villas:** a family describes the house they want, Mudrik checks the Riyadh building rules, prices it and draws the house; the design office reviews and approves. Please test it and send your notes to Abdulrhman.

**https://mudrik-frontend-puce.vercel.app**

## 1. Accounts
All accounts are demo accounts. **Passwords are sent to you separately by Abdulrhman** (they are not in this file, so it is safe to forward).

| Email | Side | What you see |
|---|---|---|
| `visitor@mudrik.demo` | Client | 6 ready examples: 4 app projects, one in each state, and 2 villa briefs |
| `reviewer@food.mudrik.demo` | Studio: Food & Coffee | Proposals sent to the food studio |
| `reviewer@booking.mudrik.demo` | Studio: Booking & Services | Proposals sent to the booking studio |
| `reviewer@listings.mudrik.demo` | Studio: Listings & Marketplaces | Proposals sent to the listings studio |
| `reviewer@villas.mudrik.demo` | Design office: Villas | Villa briefs sent to the office |
| Sign up with any email | Client (your own) | Start an app or a villa brief from zero |

The three studios and the office are invented for the demo; their prices, design fee and past projects are team test estimates. Admin accounts (studio and office admins, and the Mudrik admin) are kept by Abdulrhman; ask if you need one.

## 2. Before you start
**Use two browsers.** For example Chrome for the client and a private (incognito) window for the studio or the office. Then you can watch both sides at the same time without signing out.

**The first load can take about a minute.** The server is on a free plan and sleeps after 15 minutes without visitors. If the first page is slow, wait; after that it is fast.

**Shared examples.** Everyone uses the same visitor account, so someone may have changed the examples before you. Ask Abdulrhman to reset them before your session (one command), or sign up with your own email and start from zero.

**Language.** The site opens in Arabic. Click **English** at the top left to follow this guide in English. Sidebar items, from the top: **My projects** مشاريعي, **AI chat** المحادثة الذكية, **App preview** معاينة التطبيق, **Visual editor** محرر التصميم, **Version history** سجل الإصدارات, **Proposal & approval** المقترح والاعتماد.

## 3. Client side, apps (browser 1, `visitor@mudrik.demo`)
1. Open the site and click **Sign in**. Enter `visitor@mudrik.demo` and its password.
2. You land on **My projects** مشاريعي. Try the app projects in this order:

**a) Specialty café: Approved.** Click **Open**. In **App preview**, click through the app: menu, cart, checkout, order status. Log in with **any phone number** and use the code **1234**. Everything inside the prototype is simulated: no real login, no real payment.

**b) Jeddah Women's Salon: Changes requested.**

1. Open it, then **Proposal & approval**. Read the studio's comments, pinned to a feature and to a screen.
2. Click **Back to editing**.
3. **Visual editor**: click a button or a heading and change its colour or text. It updates at once.
4. **Version history**: undo, or restore an older version.
5. Back in **Proposal & approval**: tick *I reviewed the features and screens*, click **Send**, confirm the lock warning. The project is now locked and can no longer be edited.

**c) Burger restaurant: Draft.** Open it, then **AI chat**. Ask for a change, for example *"add loyalty points"*. An impact card shows the extra cost and time; accept it, or pick the cheaper option.

**d) Riyadh rental apartments: Waiting.** Sent and waiting for the listings studio to open it (see part 5).

## 4. Client side, villas (browser 1, same account)
**e) Al Narjis villa: Draft.** Open it. On the left is the chat; on the right, the house and the needs board.

1. **Pick a look:** click **حديث** (modern), **نجدي** (Najdi) and **كلاسيك** (classic). The whole house changes each time.
2. **Walk through it:** **Next** goes from the outside to each floor. Drag to turn the house; scroll or pinch to zoom. **Plan** shows the floor as a drawing; click a room to highlight it.
3. **Change it in the chat**, for example:
    - `زيد غرفة نوم` (add a bedroom): an impact card shows the new area and cost first; confirm it and the 5th bedroom appears on the first floor.
    - `خله نجدي` (make it Najdi): changes the look.
    - `كبر مجلس الرجال 10 متر` (men's majlis 10 m² bigger), `صغر المطبخ` (smaller kitchen).
    - `أبي قبو 250 متر` (a 250 m² basement): a basement floor appears with parking.
4. **The needs board** under the house: area needed against the allowed, the cost range against the budget, the alerts, the plot rules, each floor's rooms, the fees and the sources of every number.
5. **Download PDF**: the front of the house, a plan of every floor and the whole board.
6. To send it: tick the review box, **Send to the office**, confirm. The brief locks until the office answers.

**f) Al Malqa corner villa: Waiting.** A corner plot with a basement and the Najdi look, already sent to the office (see part 5).

## 5. Studio and office side (browser 2, a reviewer account)
**App studio:**

1. Sign in with `reviewer@booking.mudrik.demo`. You land on the **Company dashboard** لوحة الشركة.
2. The **inbox** shows the salon proposal you sent again in step 3b. Click it. This starts the review, and the client can no longer withdraw it.
3. Look at: the locked prototype, feasibility checks, the cost estimate in SAR, similar past projects and the history.
4. Decide: **Approve**, **Request changes** (add a comment pinned to a feature or a screen) or **Decline**.
5. Export: **Download JSON**, or **Print / save as PDF**.
6. Back in browser 1, refresh the visitor's project: the decision and your comments are there.

Each reviewer only sees what was sent to their own studio: `reviewer@listings.mudrik.demo` sees the rental apartments waiting in its inbox, `reviewer@food.mudrik.demo` sees the approved café.

**Design office:**

1. Sign in with `reviewer@villas.mudrik.demo` and open the **Al Malqa** brief in the inbox.
2. Walk through the house the client picked; the other two looks are shown for reference.
3. Look at the items the Amanah must confirm, the client's uploads and notes, and the needs board.
4. To ask for a change, click a room in the house or a floor or a room on the board: your comment is pinned to it. Or **Approve the brief and the preview**.
5. Back in browser 1, the client sees your answer; after an approval, the office's stamp shows on the house.

## 6. Start your own
1. In browser 1 click **New project** مشروع جديد (or sign up with your own email first).
2. **An app:** in the AI chat keep **App**, choose a studio and describe the app clearly: the features, the budget and the timeline. For example: *"A barbershop booking app: services with prices, choose a barber, pick a time, a reminder before the appointment, pay with mada. Budget 50,000 SAR, 2 months."* Arabic, English or a mix all work. Answer the questions it asks; the prototype appears in about 20 seconds.
3. **A villa:** switch the AI chat to **فلة** (Villa), choose the design office and describe the plot and the family, for example: `عندي أرض 600 م² في النرجس، 20 في 30، على شارع 20. سبعة أشخاص، مجلس رجال ونساء، والميزانية مليونين`. The board and the house appear at once; it asks at most two questions if something is missing.
4. Then edit, send, and review it from the other side as in parts 3 to 5.

## 7. Known limits (please don't report these as bugs)
- **Vague app briefs give thin prototypes.** "I want an app for my shop" can end with one screen; a clear list of features works much better.
- **Screenshot upload** applies the screenshot's colours only and says "UI detector unavailable": the detector model is off on the free server.
- **The house is an illustration**, not a design: room positions and sizes are approximate, and the licensed office designs the real house. The basement ramp is not drawn.
- **The villa chat does not understand yet:** an exact size (`خل المجلس 40 متر`; say "bigger by 10" instead), the Arabic dual (`زيد غرفتين نوم`; add one at a time), removing a whole floor, or changing the plot after the first message (start a new brief).
- **No emails yet.** The studio and the office see new items in their inbox only.
- **Shared logins are shared.** Everyone using a reviewer account sees every proposal sent to that studio. Don't type personal information.
- **The AI chat for apps has a small spending limit.** If it runs out, the chat shows an error; the ready-made projects and the villa side still work.
- **The prototype is a simulation:** logins, payments, maps and order tracking inside it are not real.

## 8. What to send back
For each problem: the account you used, the page, what you did, what you expected and what happened, and a screenshot if you can. Anything confusing in the flow is useful too.

*Mudrik public demo · first version by Abdulrhman (7 December 2026), villas added 8 December 2026 · frontend on Vercel, API on Render (free plan), demo data only.*
