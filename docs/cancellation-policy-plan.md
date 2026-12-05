# Cancellation policy: plan and before/after report

Written 2 December 2026 from the client's questionnaire answers (62 of 63 answered). "Today" means what the code on `main` plus the uncommitted work does now; I checked each point in the code.

**Status 3 December 2026: Steps 1 to 9 are built** (all uncommitted, not deployed). The app screens were not checked on a phone or emulator, real refunds were not tested (mock provider only), and WhatsApp is not sent yet (templates are in `whatsapp-templates-cancellation.md`). The wording to approve is in `cancellation-policy-wording.md`. Where the build chose a detail the plan left open:

- **Changed 5 Dec 2026 (our decision, the client's E4 answer said "ask first" for every withdrawal):** the customer is asked first only when they **chose that groomer** (held up to 30 minutes, or half the time left, then offered to everyone). With "find instantly" the job goes straight back to every partner and the customer gets one short message. A **website** booking also goes straight back out and the desk is flagged (and told to phone the customer when the desk had hand-picked the groomer). Tell the client about this change.
- The partner's "customer not available" report now ends the visit by itself (50% refund or the visit fee, the partner is paid). The refund still waits for the team to approve it.
- A stopped job where the customer asked to stop stays open until the desk enters the work done ("Close stopped job" on the desk card).
- A desk cancel asks "who is cancelling": on the customer's request the app's rules apply (charge unless waived for an emergency); when Wag & Tails cancels it is a full refund.
- Cash on delivery is counted as refused when the team sets the order to **Failed** in WooCommerce.

---

## Part 1: Points to confirm with the client before building

Some answers leave a gap, and some conflict with each other. The plan below uses the **suggested answer** in each row until the client says otherwise.

| # | Question | Why it matters | Suggested answer |
|---|---|---|---|
| C1 | **1.7:** How many late cancellations, over what period, before a customer must pay online? (The number box was left empty.) | We can't switch off "pay after service" without a number. | 3 late cancellations or unavailable visits in 90 days |
| C2 | **10.1 and the walk fees:** the partner gets **₹300** for a late cancellation, but the walk fees are only ₹50 and ₹200. | As written, a walker would get ₹300 when the customer pays ₹50, so the company loses ₹250 each time. | Grooming: ₹300. Walks: the partner gets the whole fee collected (₹50 or ₹200). |
| C3 | **4.3:** does the ₹350 "customer unavailable" fee also apply to walks? | ₹350 can be more than a whole short walk. | Grooming only. For walks, use the ₹200 "walker arrived" fee (2.4). |
| C4 | **2.3 and 2.4:** a walk booked for later where the walker is already **travelling**: what does the customer pay? | Only "before travelling" (free) and "arrived" (₹200) were answered. | Same as grooming 1.4: the customer can cancel only by contacting the team, and the team applies ₹200 or waives it. |
| C5 | **1.2:** what if the booking costs less than ₹300 (after a coupon or points)? | We can't keep more than was paid. | Keep ₹300 or the amount paid, whichever is lower. |
| C6 | **5.2:** what counts as withdrawing "often"? | "Late" is clear (within 5 hours). "Often" has no number. | 3 withdrawals in 30 days, whatever the timing |
| C7 | **4.6 and 10.3:** who decides the price of "work completed" when a service stops partway? | The app can't know how much of a groom was done. | The desk enters the amount when it closes the job. |
| C8 | **3.4:** the charge follows the **new** time after a reschedule. | Loophole: move a booking 4 hours before to next week (free, before the 3-hour reschedule limit), then cancel free. | Keep what the client chose but tell them about the loophole. Option: the charge follows the earlier of the two times. |
| C9 | **7.2:** largest amount booking desk staff may waive without approval. (Left empty.) | Owner, manager and desk staff can all waive. | No limit, but every waiver is logged with who did it. |
| C10 | **12.1:** which reasons to offer when a customer cancels. (Left empty.) | Giving a reason is required. | Plans changed · Pet unwell · Booked by mistake · Found another groomer or walker · Price · Other (with a text box) |
| C11 | **12.7:** the policy wording to publish. (Not answered.) | It must appear in the app, the terms and on the website. | I draft it from these answers. The client names who approves it. |
| C12 | **12.2:** WhatsApp messages need new templates approved by Meta (late fee, refund pending, no partner found, and so on). | Templates are made by hand in the client's Meta account. | The client or you create them from my list. Until then these messages go by app notification and email only. |

Two more things the client should know:
- **Refunds need a live payment gateway.** Razorpay is still in test mode, so online refunds can only be checked against the test gateway until launch.
- **Website coupons have no use limit today**, so "return the coupon" (9.1) changes nothing for them unless the client adds a limit, such as once per customer. App coupons for walks already have limits.

---

## Part 2: Before vs after

One example for each change. Examples use a ₹1,200 grooming booked for **Saturday 10:00** and a ₹300 walk, unless the row says otherwise.

### A. Grooming: the customer cancels

| # | Before (today) | After | Example |
|---|---|---|---|
| A1. Free cancellation deadline | Free in the app up to **3 hours** before. Later, the app says "call or WhatsApp us". | Free up to **12 hours** before. | The customer cancels Friday 20:00 (14 h before). **Before:** free. **After:** free. If they cancel Friday 23:00 (11 h before), the late rules apply. |
| A2. Late cancel, paid online | Not possible in the app. If the desk cancels, nothing is refunded automatically and nobody keeps a fee. | **₹300 is kept** and the rest is refunded once the team approves it. | ₹1,200 paid, cancelled 11 h before. **After:** the app shows "₹300 cancellation charge. ₹900 will be refunded." |
| A3. Late cancel, pay after service | No charge, ever. | **₹300 is added to the next booking.** | Cancelled 11 h before. Next month's ₹1,200 grooming shows "Late cancellation fee (12 Dec) ₹300", so the total is ₹1,500. |
| A4. How a late cancel is done | Blocked in the app (website-linked bookings). | **In the app, after the charge is shown.** The customer must confirm it. | 11 h before, the customer taps Cancel and sees "Cancelling now costs ₹300", then confirms. |
| A5. Groomer travelling | Not possible in the app (the button is hidden once the groomer starts the trip). | Still not possible in the app. The app now says **"Your groomer is on the way. Call us to cancel"** with a Call button. | Groomer starts the trip at 09:30. The customer opens the booking and sees the message and the Call button instead of Cancel. |
| A6. No groomer has accepted yet | Blocked within 3 h, even when nobody has accepted. | **Free at any time** while no groomer has accepted. | No groomer by 09:00 Saturday. The customer cancels free in the app, with a full refund. |
| A7. Repeated late cancellations | Nothing happens. | After **3 in 90 days** (C1), "Pay after service" is switched off for that customer and only online payment is offered. | Third late cancel in November. In December, checkout shows only online payment, with a short line explaining why. |
| A8. Reason for cancelling | Optional, and not asked in the app. | **Required.** The customer picks from a list (C10). | The cancel sheet has reasons such as "Plans changed" and "Pet unwell". The Confirm button stays off until one is picked. |

### B. Walks: the customer cancels

| # | Before | After | Example |
|---|---|---|---|
| B1. Walk Now, no walker yet | Free. | Free (no change). | The customer taps "Cancel request" while searching. No charge. |
| B2. Walk Now, walker accepted | Free at any time until the walker starts the trip. | **Free for 30 minutes after acceptance, then ₹50**, added to the next booking (walks are paid after the walk). | Walker accepts at 17:00. Cancelled 17:20: free. Cancelled 17:40: ₹50 on the next walk. |
| B3. Later walk | Free until the walker starts the trip. | Free **until the walker starts travelling** (no change). After that, by contacting the team (C4). | Walk at 18:00, walker starts the trip 17:40. Cancelled at 17:30: free. At 17:45 the app says "Call us". |
| B4. Walker has arrived | Not possible in the app. The walker can report "customer not available". | The team cancels with a **₹200 fee** added to the next booking. | Walker at the door at 18:00, customer says "not today". The walker reports it and the desk applies ₹200. |

### C. Rescheduling

| # | Before | After | Example |
|---|---|---|---|
| C1. Free reschedule deadline | Up to **3 hours** before (the same setting as cancelling). | Up to **3 hours** before, now set **separately** from the 12-hour cancel deadline. | Moved at 06:30 Saturday (3.5 h before): free. At 07:30: "Call us to move this booking". |
| C2. How many times | No limit. | No limit (no change). | Moved three times. All allowed. |
| C3. After the deadline | Blocked: "call or WhatsApp us". | Same, and the desk decides. Wording updated. | At 08:00 Saturday the app shows "Our team will help" and a Call button. |
| C4. Cancel after a reschedule | There is no charge, so the time didn't matter. | The charge follows the **new** time (see the loophole in C8). | Moved from Saturday to the next Wednesday, then cancelled on Monday (more than 12 h before Wednesday): free. |

### D. Customer unavailable or service stopped

| # | Before | After | Example |
|---|---|---|---|
| D1. Wait at the door | **15 minutes**, then the partner may report "customer not available". | **20 minutes.** | The groomer arrives at 10:00. The report button unlocks at 10:20. |
| D2. Steps before reporting | Photo at the door required. | **Call the customer, take a photo, contact the team.** The app checks off each step (the call through the in-app Call button, the photo, and "Call the team"). | At 10:20 the groomer sees three steps. "Report" works only when all three are done. |
| D3. Customer unavailable, paid online | The desk decides by hand. No refund happens automatically. | **50% refunded** after approval. The partner gets ₹300. | ₹1,200 paid, nobody home. **After:** ₹600 refunded, groomer paid ₹300. |
| D4. Customer unavailable, pay after service | No charge. | **₹350 visit fee** added to the next booking (grooming, C3). | Next booking shows "Missed visit fee ₹350". |
| D5. Pet aggressive or unsafe | "Stop job". The desk decides by hand. | **No charge.** A full refund if paid online. No penalty for the partner. | The groomer stops at 10:15 because the dog bites. The customer pays nothing and the ₹1,200 is refunded after approval. |
| D6. Pet becomes unwell | Same as D5. | **No charge**, the same as D5. | Dog vomits at 10:30. The service stops and nothing is charged. |
| D7. Customer stops it partway | Same as D5. | The customer pays for **work completed**. The desk enters the amount (C7) and the partner gets it. | Customer stops after the bath. The desk enters ₹500, so ₹700 is refunded and the groomer is paid for the ₹500 of work. |

### E. Partner cancels or does not come

| # | Before | After | Example |
|---|---|---|---|
| E1. Latest point to withdraw | Any time **before arriving** ("Release job"). | Up to **5 hours** before in the app. Later, only by calling the team. | Release at 04:00 Saturday (6 h before): allowed. At 06:00 the app shows "Call the team to withdraw". |
| E2. Penalty | None. The release is only counted. | **₹200** for a late withdrawal (within 5 h, done through the team) or for withdrawing often (C6). It goes on the partner's account. | The partner withdraws 2 hours before. ₹200 is added to what they owe. |
| E3. Accepted without penalty | No penalty for anything. | Only **"unsafe pet or premises"** (illness and breakdowns are penalised). | The partner picks the "Unsafe pet or premises" reason: no ₹200. |
| E4. What happens next | Offered to all partners straight away. | **Ask the customer first:** find someone else, choose a new time, or cancel with a full refund. | The customer gets "Your groomer can't make it" with three buttons. |
| E5. Customer gets | Nothing set. | **An apology and a full refund** (if they cancel). | The message starts "We're sorry…". If they cancel, the ₹1,200 is refunded in full after approval. |
| E6. Partner is late | At 15 minutes before the start with no trip started, the desk is flagged. The customer has no option. | At **30 minutes after the start time** with no arrival, the customer can **cancel free with a full refund** in the app. | At 10:30 the groomer hasn't arrived. The booking shows "Cancel free – your groomer is late". |

### F. Nobody accepts the booking

| # | Before | After | Example |
|---|---|---|---|
| F1. Walk Now search length | **Never closes.** It searches until the customer cancels. | **Closes after 15 minutes**, with a "No walker found" message. Nothing to refund, since walks are paid after. | Requested 17:00. At 17:15 the customer sees "No walker free right now. Try again or book for later." |
| F2. Later walk: when walkers see it | Only **30 minutes before** the walk. | **As soon as it is booked** (part of Group 1, step 1). | A walk booked on Monday for Friday is shown to walkers on Monday. |
| F3. Later walk: warn the customer | Never. | **3 hours before**, if no walker has accepted. | Walk at 18:00. At 15:00 the customer gets "No walker yet – we're still looking". |
| F4. Later walk: close | Never. | **60 minutes before** the walk. | At 17:00 the walk closes: "Sorry, no walker was free". |
| F5. Grooming: warn the customer | Only the desk is told (from 15 minutes to 2 hours after booking). | The desk is still told. **The customer is told 4 hours before.** | At 06:00 Saturday: "We're still finding a groomer for 10:00". |
| F6. Grooming: at the appointment time | It just stays open. | **The team calls to agree a new time.** The desk card turns red with "Call customer". | At 10:00 the desk sees "No groomer – call customer" at the top of the list. |
| F7. What the customer gets | No refund happens automatically. | **A full refund** (after approval). | ₹1,200 refunded and the message says when it will arrive. |

### G. Cancelled by Wag & Tails; charges waived

| # | Before | After | Example |
|---|---|---|---|
| G1. Team cancel reasons | The plugin offers a reason list plus "Other". | The list is set to the client's six reasons: No partner available, Partner emergency, Weather or traffic, Unsafe pet or premises, Duplicate booking, Suspected misuse. | The desk cancels a duplicate and picks "Duplicate booking". |
| G2. Who can waive a charge | There are no charges to waive. | **Owner, manager and desk staff.** Each waiver is logged with the person's name. | The desk removes a ₹300 fee and the log shows "Waived by Riya, 2 Dec". |
| G3. Emergency waivers | None. | Pet illness or death, a family medical emergency, or a natural disaster or curfew: **charge waived, no proof needed.** A "Waive: emergency" button sits in the desk panel. | The customer calls: "my dog died". The desk taps Waive and picks "Illness or death of the pet". |

### H. Refunds

| # | Before | After | Example |
|---|---|---|---|
| H1. Where to | Manual, in Razorpay. | **To the original payment method.** | Paid by UPI, refunded to the same UPI. |
| H2. Automatic? | Nothing is automatic except the "slot taken while paying" case. | **Every refund waits for team approval.** A "Refunds to approve" list is added to the panel, and Approve sends it to Razorpay. | After a cancel, the desk sees "₹900 for WT-1042 · Approve / Change / Reject". |
| H3. Timing message | The app terms say **5–7 business days**. | **"Payment will be credited to the original payment method within 7–10 days."** | Shown on the booking and in the refund message. |
| H4. Deductions | None. | **None** (no change; the policy says so). | ₹1,200 refunded in full when the cancellation is free. |
| H5. Cash customers owed money | Nothing defined. | Refunded by **UPI**. The desk records the UPI reference in the panel. | Customer paid ₹500 cash for a stopped job. The desk sends ₹500 by UPI and records the reference. |

### I. Coupons and reward points

| # | Before | After | Example |
|---|---|---|---|
| I1. Coupon, free cancellation | Never given back. App coupons stay counted as used. Website coupons have no use limit, so this doesn't matter for them. | **Given back** (no longer counted as used). | Used FIRST100, cancelled 2 days before, and can use FIRST100 again. |
| I2. Coupon, late cancel or unavailable | Never given back. | **Not given back** (no change, now written down). | Cancelled 11 h before: FIRST100 stays used. |
| I3. Points | **Always** returned on any cancellation. | Returned only for a **free cancellation** or when **a partner or Wag & Tails cancels**. Not for late cancellations. | Used 200 points, cancelled 11 h before: points not returned. |
| I4. Expired coupon, our fault | Nothing. | A **replacement coupon** is issued. | The groomer withdraws, FIRST100 expired yesterday, and the customer gets a new coupon of the same value. |

### J. Partner pay

| # | Before | After | Example |
|---|---|---|---|
| J1. Late cancel or unavailable | Nothing. | **₹300** (grooming). For walks, the fee collected (C2). | Customer cancels 11 h before: the groomer's earnings show "+₹300 cancellation pay". |
| J2. Fee not collected | Not applicable. | **No pay** until the fee is collected. For pay-after customers, it is paid when the next booking is paid. | The ₹300 is added to the customer's next booking. The groomer is credited when that booking is paid. |
| J3. Stopped partway | Nothing. | Paid for **work completed**, from the desk's amount (C7). | The desk enters ₹500 of work, so the groomer gets their share of ₹500. |
| J4. Team members and freelancers | Not defined. | **Same rules** for both. For salaried team members, the ₹300 and the ₹200 penalty go through their monthly pay. | A team groomer withdraws late and the ₹200 is shown on their pay sheet. |

### K. Store orders

| # | Before | After | Example |
|---|---|---|---|
| K1. When an order can be cancelled | Only an **unpaid online** order, which is dropped automatically. A paid or COD order can't be cancelled in the app. | **Any order, until it is dispatched**, from the order page. | A paid order that is still "Packed" can be cancelled. Once it is "Out for delivery", the button is gone. |
| K2. How | Not available. | **In the app.** A paid order goes to the refund approval list. | Tap "Cancel order", pick a reason, and the refund is pending approval. |
| K3. Part of an order | Not possible. | **Not possible** (no change). | The cancel button cancels the whole order. |
| K4. Coupon minimum | Not applicable. | No effect, because only whole orders can be cancelled. | No example needed. |
| K5. COD refused at the door | Nothing is recorded. | After **2 refusals**, Cash on delivery is hidden for that customer. | The second refused COD parcel means the next checkout shows online payment only. |
| K6. Non-cancellable products | None. | None (no change). | No example needed. |

### L. Messages and where the policy is shown

| # | Before | After | Example |
|---|---|---|---|
| L1. How customers are told | WhatsApp and email from the website for desk cancellations. App notifications for some changes. | **App notification, WhatsApp and email** for every cancellation, charge and refund (WhatsApp once the templates are approved, C12). | Late cancel: a notification, a WhatsApp message and an email, all showing ₹300 kept and ₹900 refunded within 7–10 days. |
| L2. Team alerts | An email to the single address in the website settings. | **All team members are told about all cancellations.** | Every staff login gets a panel alert, and an email goes to each one. |
| L3. Where the policy is shown | The app terms say 3 hours, "one free reschedule" and 5–7 days. All three are now wrong. | Shown **before booking or ordering, in booking and order details, in the app terms and on the website.** It must be the same text everywhere. | The checkout shows "Free cancellation until Fri 22:00 · Policy". |
| L4. Same rules everywhere | The app cut-off applies to app bookings only. Website and phone bookings follow whatever the desk does. | **The same rules for app, website, phone and desk bookings**, in every city. | A booking made on the website also gets ₹300 kept when cancelled 11 h before. |

---

## Part 3: Plan

**Rule followed:** for every new screen or visible change, you get PNGs first and I build only after you approve them.

### Step 0: Confirm the gaps (client)
Send the client the twelve points in Part 1 (C1–C12) as a short message. Building can start on the parts they don't affect (Steps 1, 5 and 6) while we wait.

### Step 1: One set of rules, set in the client's panel (server and plugin)
- Add all the numbers to the plugin's **Apps and partners → Settings**, so the client can change them without an app update: free cancel 12 h, late fee ₹300, reschedule 3 h, Walk Now free 30 min then ₹50, walker-arrived fee ₹200, door wait 20 min, unavailable refund 50% or ₹350 fee, partner withdraw 5 h, penalty ₹200, partner late 30 min, partner cancellation pay ₹300, Walk Now search 15 min, later-walk warning 3 h and close 60 min, grooming warning 4 h, late-cancel limit for the online-only switch, and COD refusals 2.
- One server function decides every case: given a booking, the time and who is cancelling, it returns the fee, the refund, whether the coupon and points come back, the partner's pay, and the words to show. The app, the website and the desk all use it, which gives the same rules everywhere (L4).
- Unit tests for every row of Part 2.

### Step 2: Customer cancel and reschedule (app) – PNGs first
- Cancel sheet: the charge with its reason ("Cancelling now costs ₹300 because it is less than 12 hours before"), the refund amount and timing, a required reason, then Confirm.
- Booking details: a "Free cancellation until Fri 22:00" line, "Call us" when cancelling isn't allowed (partner travelling, after the reschedule deadline), and "Cancel free – your groomer is late" after 30 minutes.
- Reschedule with its own 3-hour limit, and the charge following the new time.
- The policy line on the checkout screens.

### Step 3: Money (server and plugin)
- **Charges for pay-after customers:** a list of unpaid fees on the customer's account, added to their next booking and shown in its bill. The desk can waive them.
- **Refund approval list** in the panel: Approve sends it to Razorpay, and Change and Reject are logged. Cash refunds are recorded with a UPI reference.
- Coupons back or not, points back or not (I1–I4), and replacement coupons.
- The online-only switch after repeated late cancellations, and COD off after 2 refusals.
- Partner pay: ₹300 or the fee collected, credited only when collected, and work completed. Penalties go through the existing partner account ledger.

### Step 4: Partner side (partner app) – PNGs first
- "Release job" only up to 5 hours before, after that "Call the team". A reason list where only "Unsafe pet or premises" has no penalty.
- The three door steps (call, photo, call the team) with a 20-minute timer.
- "Stop job" with reasons: aggressive or unsafe, pet unwell, customer asked to stop.
- Earnings show cancellation pay and penalties.

### Step 5: When nobody accepts (server and app)
- Walk Now closes after 15 minutes.
- Later walks are shown to walkers as soon as they are booked (merged with Group 1, step 1), with a warning 3 hours before and a close 60 minutes before.
- Grooming warning 4 hours before. At the appointment time the desk card asks the team to call.
- "Partner withdrew – what would you like?" for the customer (E4).

### Step 6: Desk (plugin)
- The six team-cancel reasons, Waive and Waive-emergency buttons with a log, alerts to every team member, and the refund list from Step 3.
- The website's own booking and cancel pages follow the same rules (L4).

### Step 7: Store orders
- "Cancel order" until dispatch for paid and COD orders, with a reason and a refund pending approval.

### Step 8: Messages and policy text
- I draft the policy wording (C11) for the client to approve. It goes in the app terms, checkout, booking details, order details and the website page.
- New messages by app notification and email, with a list of WhatsApp templates for the client to create (C12).
- Old wording removed: 3 hours, "one free reschedule", 5–7 days.

### Step 9: Testing
- Server: every row of Part 2 as an automated test, plus the existing 143 end-to-end suites.
- Plugin: tests against the staging website (Docker).
- Emulator: one pass for each new screen (customer cancel, reschedule, partner release, door steps, store cancel), kept short.
- Not testable before launch: real refunds (Razorpay test mode) and WhatsApp (templates not approved).

### Order and dependencies
1. Step 0 runs alongside everything else.
2. Step 1 comes first, because every other step uses its rules.
3. Steps 2, 4 and 7 need PNG approval, so I'll prepare those PNGs while Step 1 is being built.
4. Step 5 overlaps Group 1, step 1 (late walkers seeing waiting walks). Do them together.
5. Step 8 needs the client's approval of the wording.
