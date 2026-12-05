# Cancellation policy: where we stand

Checked 5 December 2026, by reading `docs/cancellation-policy-plan.md` and the real code. I did not run any tests, servers or apps, so "tested" below means "an automated test exists in the code", not "I just ran it".

Words used in the Status column:
- **Built and tested**: built, and covered by automated tests that use the mock payment provider.
- **Built, not tested on a device**: built and covered by automated tests, but nobody has tapped through it on a phone, emulator or the live website panel.
- **Partly built**: some of it exists, some does not.
- **Not built**.
- **Waiting for client**: we need the client's answer first.

Commit state (matters for deploying): Steps 1 to 3 are already committed (commits 03d850f, 4401c34, a5ab52d). Steps 4 to 9 are not committed. The new files `no-partner.service.ts`, the migration `20261203180000_cancellation_partner_side`, the wording doc, the WhatsApp doc and `cancel-partner-side.e2e.ts` are untracked.

---

## A. Status of every step

### Part 3 steps

| Step | What it is | Status | Evidence |
|---|---|---|---|
| 0 | Send the client the 12 open points (C1 to C12) | Done in effect: we used the suggested answers. The client has not confirmed them. See the C table below. | `docs/client-cancellation-questions.md` |
| 1 | One set of rules, numbers set in the plugin panel | Built and tested | `apps/api/src/policy/cancellation-policy.ts` (+ `.spec.ts`, 55 tests), `apps/api/src/wp/wp-link.ts` (31 rules with defaults), `wp-plugin/includes/config.php`, `apps.php`, settings card in `wp-plugin/assets/app.js` (the card itself has not been looked at in a browser) |
| 2 | Customer cancel and reschedule in the app | Built, not tested on a device | `policy/cancel-quote.ts` (+ spec), `bookings.service.ts` (`cancel`, `cancelQuote`, `assertSelfService`), `customer-mobile/src/components/CancelSheet.tsx`, `app/booking/[id].tsx`, `grooming/review.tsx`, `walking/checkout.tsx` |
| 2a | Cancel drawer shows charge, refund, required reason, policy link | Built, not tested on a device | `CancelSheet.tsx`, `CUSTOMER_CANCEL_REASONS` |
| 2b | "Call us" drawer when the groomer is on the way or too close to reschedule | Built, not tested on a device | `TeamSheet` in `CancelSheet.tsx` |
| 2c | "Your groomer is running late" card, free cancel after 30 minutes | Built, not tested on a device | `decideCancel` in `cancel-quote.ts`, `lateCard` in `booking/[id].tsx` |
| 2d | Reschedule has its own 3-hour limit | Built, not tested on a device | `reschedule()` in the policy, `assertSelfService` |
| 2e | Policy text shown at checkout | Partly built. Grooming and walking checkout have the "Cancellation policy" link. The store checkout does not. | `grooming/review.tsx`, `walking/checkout.tsx` |
| 3 | Money: refund approval list, charges on the next booking, coupons, points, partner pay | Built, not tested on a device (real refunds never tried) | `policy/cancel-money.service.ts` (+ spec), `payments/refund-approvals.service.ts`, `panel.controller.ts`, migration `20261202180000_cancellation_money`, `test/e2e/cancel-money.e2e.ts`, plugin "Refunds" page in `app.js` |
| 3a | Charges added to next booking and shown in the bill | Built, not tested on a device | `owedLines`, `applyOwed`, `markCollected`; `owedFees.ts` in the customer app |
| 3b | Refunds to approve (Approve / Change / Reject) | Built; only the mock provider has been used | `refund-approvals.service.ts`, `razorpay-webhook.controller.ts` |
| 3c | Coupon back (free cancel) or not (late) | Built and tested | `restoreCoupon` in `cancel-money.service.ts` |
| 3d | Replacement coupon when our fault and the coupon expired (I4) | Built and tested. The older memory note said "not built"; that is out of date. | `replacementCoupon` + spec test at line 80 of `cancel-money.service.spec.ts` |
| 3e | Points back only for free cancels or when we or the partner cancel | Built, not tested on a device | `keepPoints` flag in `wp-jobs.service.ts` and `wp-plugin/includes/bookings.php` |
| 3f | "Pay online only" after 3 late cancels in 90 days | Built, not tested on a device | `mustPayOnline`, `PAY_ONLINE_REQUIRED` in `bookings.service.ts`, `review.tsx` |
| 3g | COD off after 2 refused orders | Built and tested | `wp-store.service.ts`, `store.e2e.ts` |
| 3h | Partner pay: Rs 300 or the fee collected, paid only when collected | Built, not tested on a device | `customerFee.partnerPay`, `commission.service.ts` (earnings show "cancellation pay") |
| 3i | Cash customer refunded by UPI with a reference | Partly built. The panel has an "I paid by UPI" button, but nothing in the code ever creates a UPI-type refund request, so it never appears. | `refund-approvals.service.ts` (`recordUpi`), `app.js` line ~3281 |
| 4 | Partner side (partner app) | Built, not tested on a device | `partners.service.ts`, `partner-mobile/app/job/[id].tsx`, migration `20261203180000` |
| 4a | Release job: only up to 5 hours before, otherwise "Call the team"; reason list | Built, not tested on a device | `releaseJob`, `problemInfo`, `CALL_TEAM` |
| 4b | Penalty for late or frequent withdrawal | Waiting for client (switched OFF, default 0, as decided) | `partnerPenalty: 0` in `wp-link.ts`; spec checks it is 0 |
| 4c | Door steps (call customer, photo, call team) and 20-minute wait | Built, not tested on a device | `doorStep`, `customerNotAvailable`, `DoorSteps` in `job/[id].tsx` |
| 4d | Customer not available ends the visit by itself (50% refund or Rs 350 fee, partner Rs 300) | Built, not tested on a device. Matches decision 3. | `customerUnavailable()`, `customerNotAvailable` |
| 4e | Stop job with reasons (unsafe, unwell, customer asked) | Built, not tested on a device | `stopJob`, `closeStoppedJob` |
| 4f | Earnings show cancellation pay and penalties | Built, not tested on a device | `commission.service.ts` lines ~549 to 583, `earnings.tsx` |
| 4g | Late withdrawal "through the team" is recorded | Not built. `recordWithdrawal(..., 'by_team')` exists but nothing calls it. When the desk removes a partner, no reason or count is logged. | `partners.service.ts` line 765, `wp-desk.service.ts` `unassign` |
| 5 | When nobody accepts | Built, not tested on a device | `policy/no-partner.service.ts` (runs every minute), `reminders.service.ts`, `cancel-partner-side.e2e.ts` |
| 5a | Walk Now closes after 15 minutes | Built, not tested on a device | `closeWalkNow` |
| 5b | Later walks shown to walkers at booking, warn at 3 h, close at 60 min | Built, not tested on a device | `laterWalks`, `reminders.service.ts` |
| 5c | Grooming: warn customer 4 h before; at appointment time the desk is told to call | Built, not tested on a device | `grooming()`, flag `call_customer` |
| 5d | Groomer withdraws: customer chooses (find someone / new time / cancel) | Built for APP grooming only. This is the part that needs to change (see D). | `releaseJob` (hold), `unassign` in `wp-jobs.service.ts`, `chooseAfterWithdrawal`, `booking/[id].tsx` line ~231, `withdrawalWaitEnded` |
| 5e | Walker withdraws from a walk | Partly built. The walk goes straight back to all walkers; the customer is not told. | `unassign` (no customer message when there is no hold) |
| 6 | Desk (plugin) | Built, not tested in a browser | `wp-plugin/includes/bookings.php`, `panel.php`, `app.js`, `wp-ingest.service.ts` |
| 6a | Six team cancel reasons, "customer asked / we cancel" choice | Built | `bookings.php` (`cancelBy`), `TEAM_CANCEL_REASONS` |
| 6b | Waive for emergency, logged with the person's name | Built | `waivedCancel`, `cancelWaiveBy` |
| 6c | Waive button on a charge already listed under "Charges" | Partly built. It marks the charge as waived but does not send back money already kept from an online payment. Only waiving at cancel time (6b) does that. | `cancel-money.service.ts` `waive` |
| 6d | All team members told of every cancellation | Partly built: email to every desk and admin user. A panel alert is not confirmed. | `wt_team_emails()` in `bookings.php` |
| 6e | "Close stopped job" with work done | Built, not tested in a browser | `jobs/:id/close-stopped`, `panel.php` line 217 |
| 6f | Website's own booking and cancel pages | Not applicable today. The website has no customer self-cancel; cancels go through the desk. The "Cancellation policy" page on the website is the client's own page. | `skin.php` |
| 7 | Store orders: cancel until dispatched | Built and tested (mock) | `orders.service.ts` (`cancelByCustomer`), `store.e2e.ts`, `store/order/[id].tsx`. Matches decision 4. |
| 7a | Coupon given back on a cancelled store order | Not built | not in `orders.service.ts` |
| 8 | Messages and policy text | Partly built | see below |
| 8a | Policy wording drafted | Built; client has not named an approver | `docs/cancellation-policy-wording.md` |
| 8b | Live policy shown in app Terms | Built. Approved to keep (decision 6). | `legal/terms.tsx`, `GET /config/cancellation-policy` |
| 8c | Old wording ("3 hours", "one free reschedule", "5-7 days") removed | Built. A search of the apps and plugin finds none left. | grep |
| 8d | App notifications for cancels, charges, refunds | Built | `NotificationsService` pushes throughout |
| 8e | WhatsApp: 12 new templates | Not built. The templates are only a list. The website still sends its single old "cancelled" message. | `docs/whatsapp-templates-cancellation.md`, `notify.php` |
| 9 | Testing | Partly done | see section B(iv) |

### Part 1: points to confirm with the client

| # | Question | Status | What the code does |
|---|---|---|---|
| C1 | Late cancels before online-only | Built with the suggestion; client not confirmed | 3 in 90 days (`lateCancelLimit`, `lateCancelDays`) |
| C2 | Partner pay vs the Rs 50 and Rs 200 walk fees | Built with the suggestion; client not confirmed | Grooming Rs 300; walks the whole fee collected |
| C3 | Rs 350 unavailable fee for walks | Built with the suggestion; client not confirmed | Grooming only; walks use the Rs 200 fee |
| C4 | Later walk, walker already travelling | Built with the suggestion; client not confirmed | "Call us"; the team applies the fee |
| C5 | Booking under Rs 300 | Built with the suggestion; client not confirmed | Keeps the lower of Rs 300 and what was paid |
| C6 | What "often" means for withdrawals | Waiting for client (and penalties are off) | Counted as 3 in 30 days, but nothing is charged |
| C7 | Who prices "work completed" | Built with the suggestion; client not confirmed | The desk enters it |
| C8 | Charge follows the new time after a reschedule (loophole) | Built as the client chose; the loophole is not closed. No record that the client was told. | The new time is used |
| C9 | Largest waiver without approval | Built with the suggestion; client not confirmed | No limit, always logged |
| C10 | Cancel reasons | Built with the suggestion; client not confirmed | Six reasons, required |
| C11 | Policy wording | Waiting for client (approver not named) | Drafted; live in the app |
| C12 | WhatsApp templates | Waiting for client (templates must be made in their Meta account) | Not sent |

---

## B. What is left

### (i) Code work for us (most important first)

1. **Partner withdrawal rule change (decision 2).** Hold the job for the customer only when the customer chose that partner. "Find instantly" jobs and website jobs go straight back to everyone, with one information message to the customer. Needs a code change in `releaseJob` and `unassign` (see D).
2. Waiving a charge that was kept from an online payment should also create a refund. Today it only changes the label.
3. Create a UPI refund request when money is owed to a customer who paid cash (H5). Today the "I paid by UPI" button has nothing to act on.
4. Record late withdrawals made through the team (call the team case): reason, time, count. At least log it, even with the penalty at 0.
5. Tell the customer when a walker withdraws from a walk (the walk goes back out silently today).
6. Add the "Cancellation policy" link to the store checkout (L3).
7. Give back the coupon on a cancelled store order (not built).
8. Wire the 12 WhatsApp messages into the plugin once the templates exist (the plugin currently has one "cancelled" message only).
9. Close the reschedule loophole (C8) only if the client asks.
10. Website bookings offering "choose a partner" (decision 7). Needs design first.
11. Team members on the monthly pay sheet: penalties and cancellation pay for salaried staff go on the ledger but no pay-sheet link exists (low priority, penalties are off).

### (ii) Needs the client's answer

1. Partner withdrawal: confirm "ask only when the customer chose that partner; everyone else goes straight back out". The plan row E4 says ask first for everyone, so we need this in writing.
2. Partner penalty: is it Rs 200, and when does it switch on? Until then it is 0.
3. What counts as withdrawing "often" (C6).
4. Confirm the suggested answers C1 to C5, C7, C9, C10 (we built them as suggested).
5. Tell them about the reschedule loophole (C8) and ask if they want it closed.
6. Name the person who approves the policy wording; paste the same text on the website's own Cancellation policy page.
7. Create the 12 WhatsApp templates in Meta (or approve us doing it).
8. Website coupons have no use limit, so "coupon given back" does nothing for them unless they add a limit.

### (iii) For you to deploy or do by hand

1. Commit Steps 4 to 9 (still uncommitted). Do not run `deploy.sh` until the apps and the server go out together (earlier rule).
2. Run the two untracked database migrations on the server: `20261203090000_partner_discount_funding` (partner discount, not cancellation) and `20261203180000_cancellation_partner_side`. The earlier `20261202180000_cancellation_money` is committed but must also be applied if it has not been.
3. Upload plugin 1.20.0 to the website. After upload, open Apps and partners and check the "Cancellations and refunds" card. If the client already saved that page, their saved numbers beat our defaults (for example, an older saved door wait of 15 minutes stays until changed). Check the partner penalty field shows 0.
4. Release new customer and partner app builds (`CancelSheet`, withdrawal choice, door steps and release reasons are app changes).
5. Create the WhatsApp templates in the client's Meta account.
6. Real payments: the Razorpay SDK is not added to the apps, the webhook needs registering, and the keys in `apps/api/.env` are live keys. Do not run refunds against live keys by accident.
7. Paste the policy wording on the website's Cancellation policy page.

### (iv) Testing not done

1. Emulator or phone pass of: customer cancel drawer (free, late online, late pay-after, nobody accepted, walk fee), partner-late card, withdrawal choice card, store order cancel, pay-online-only message, partner release reasons, door steps and "customer not available", stop job.
2. Plugin in a browser: settings card, Refunds page (approve, change, reject, UPI), Charges list and waive, desk cancel dialog with waiver, "Close stopped job".
3. Staging integration script (`infra/wp-staging/tests/apps-integration-test.js`): edited for the new rules but not re-run after the latest changes. It does not cover waivers, `cancelBy`, points kept, or "close stopped job".
4. Real refunds through Razorpay in test mode (only the mock provider has been used).
5. The automated suites for the latest work (unit and `cancel-partner-side`, `store`, `cancel-money` e2e) were reported passing in earlier notes; I did not re-run them today.
6. WhatsApp sending: cannot be tested before the templates are approved.

---

## C. Where the code and the plan disagree, or the status note is wrong

1. **Status note says everything is uncommitted.** Steps 1 to 3 are committed (03d850f, 4401c34, a5ab52d). Only Steps 4 to 9 are uncommitted.
2. **Penalty Rs 200 (plan E2, J4, Part 3 Step 4).** The code default is 0 and the app hides it. The plan table still says Rs 200, and the memory note for Step 4 says "Rs 200 when late". Update both.
3. **Plan E4 says ask the customer first, for everyone.** The code asks for every APP grooming booking, never for walks or website bookings. Decision 2 says ask only for a chosen partner. Neither matches yet.
4. **Withdrawal loses who was chosen.** `unassign` resets the booking to "any partner" before anything is decided, so the "customer chose this partner" fact is gone. The change in B(i) item 1 must read it before it is wiped.
5. **The old memory note says replacement coupons (I4) are not built.** That is out of date. They exist and have a unit test. Only the store-order side is not built.
6. **Plan Step 6 / L2 "alerts to every team member".** Built as email; panel alerts not confirmed.
7. **Plan H5 UPI refund for cash customers.** Button exists, but no code creates the request.
8. **Plan L3 "shown before booking or ordering".** Missing on the store checkout.
9. **Plan F1 wording.** The push message says "No walker free right now". The walking screen text says "This walk expired before a walker took it". Close, not the same.
10. **Plan Part 3 Step 6, "website's own cancel pages".** The website has no customer self-cancel page, so this is not needed; everything goes through the desk.
11. **Late withdrawal through the team** (plan E1, "only by calling the team"): the in-app block works, but the desk has no matching "partner withdraws late" action, so it is not recorded.

The other decisions check out against the code: client answers used as the numbers (decision 1), customer-not-available ends the visit by itself (3, `partners.service.ts` line 806), store cancel until dispatched (4, `ORDER_CANCELLABLE = placed, packed`), live policy in the Terms (6), the website group sends a desk-picked groomer's withdrawal back out with a "please phone the customer" desk flag (`wp-jobs.service.ts` line ~319). Decision 7 (website "choose a partner") is not built.

---

## D. Recommended order

1. **Get the client's answers (small).** Send one short message covering B(ii) items 1 to 7: the withdrawal rule, the penalty amount, "often", the suggested answers, the loophole, wording approver, WhatsApp templates.
2. **Commit and deploy what is built (small to medium, mostly your hands).** Commit Steps 4 to 9, apply the two migrations, upload plugin 1.20.0, and build the apps together with the server. This makes the work safe and real before more is added.
3. **Build the withdrawal change (medium).** Read the "chosen partner" fact before it is wiped; hold only for chosen partners; for everyone else send one information message and go straight out. Update the app's Terms line, the wording doc, the WhatsApp template `partner_withdrew`, and the `cancel-partner-side` tests.
4. **Fix the small money gaps (small to medium).** Waive of a kept charge also refunds; UPI refund requests for cash customers; log late withdrawals through the team; tell the customer on a walker withdrawal; policy link in store checkout; coupon back on store cancel.
5. **Run the emulator and plugin pass (medium).** Use B(iv) items 1 to 3 as the checklist; keep it short and fix what breaks.
6. **Test refunds with Razorpay test keys (medium, needs you).** Add the SDK and webhook per the existing notes and try one real approve and one rejection in test mode.
7. **Switch on WhatsApp (small to medium, after templates are approved).** Wire the 12 templates into the plugin and send one of each to a test number.
8. **Later, with a design first (large).** "Choose a partner" for website bookings, and, if the client asks, closing the reschedule loophole.
