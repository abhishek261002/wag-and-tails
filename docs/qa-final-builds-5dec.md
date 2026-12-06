# QA of the final builds and the live test server (5 December 2026)

Tested the new customer and partner app builds (EAS preview builds a8c9b137 and f790cbf8) on an Android emulator against the live test server (api.wagandtails.in), with the QA customer (QABuddy) and the QA groomer and walker. Later the same night the staging admin panel and the staging booking form were tested too (login from `docs/claude_secrets/.env`, never printed); see the section at the end.

## What worked

| Area | Result |
|---|---|
| Customer: login with the on-screen code | Works |
| Customer: Bookings screen, day dropdown ("Any time", "7 days") | Works, pill sits at the end of the tab row |
| Customer: booking flow (pet, address, package, date, time, note, review) | Works |
| Customer: "Choose Partner" lists QA G. (online, 5.0, 7 jobs) | Works |
| Customer: checkout shows the Cancellation policy link | Works |
| Customer: live policy text from the server | Correct numbers, includes the two new lines about a chosen groomer and "find instantly" |
| Chosen groomer: request reaches the groomer, who claims it | Works. The request window is 10 minutes; after that it becomes a "find instantly" job (the customer gets "Finding another partner") |
| Partner release screen, chosen booking | "The customer chose you, so they are told first and choose what happens next" |
| Partner release screen, find-instantly booking | "The job goes straight back to the other partners" |
| Partner release: no penalty labels (penalties are off) | Correct |
| Customer card after the chosen groomer gives it back | "We're sorry, your groomer can't make it" with the three choices. "Cancel with a full refund" cancels at once |
| Find-instantly give-back: customer message | "Finding you another groomer. Your groomer for QABuddy had to step back..." received as a push |
| Door steps panel (arrived) | Three steps shown, "Call the customer" ticks after tapping Call, timer counts down, "Customer not available" stays disabled until done |
| Stop job (pet unsafe) | "The customer will not be charged", booking closed with no charge |
| Walk booked for later: walker sees it, accepts, gives it back | Works. Customer receives "Finding you another walker" |
| New server routes (withdrawal choice, door step, problem info, groomer list) | All present on the live server |

## Problems found

1. **Door wait is 15 minutes on the live plugin, the plan says 20. (Staging is now set to 20 and the apps pick it up; the live plugin still needs the change.)** The number comes from the plugin setting "wait at the door" saved on the connected site. Change it to 20 under Apps and partners, in the staging site and later the live one. Every other number the server uses matches the plan.
2. **Receipt on a cancelled booking said "You pay the partner ₹900, Status pending".** Fixed in the code afterwards (a cancelled, unpaid booking now shows "Total" and no pending status); needs the next app build.
3. **A Walk Now cannot be given back in the app.** It starts now, so the 5-hour rule always says "call the team". This follows the rule as written, but check that the client wants it.
4. ~~The partner's Open jobs card does not show that the customer chose that partner.~~ Wrong: the card shows a "Requested for you" tag (checked on screen 6 December).
5. **After a walker gives a walk back, the walk waits as "needs a partner".** I could not test a second walker accepting it, because there is only one QA walker.

Wording fixed in the code afterwards (needs the next app build): the "Find Instantly" hint, the note under a chosen partner, the waiting screen for a chosen partner, and the cancel box on the waiting screen.

## Not tested

- Store order cancel (a test order might create a real WooCommerce order).
- Real Razorpay refunds.
- The full no-show end (waiting out the timer, photo, call the team). Finishing it would leave a ₹350 charge on the QA customer.

## Test data left on the live test server (delete before launch)

- QA customer +919000000101: grooming bookings 2b60b0e5 (cancelled), 73d98619 (cancelled), f30b6c17 (stopped); walks 9b30cb78, 91c30dc6, 56bb09e2 (all cancelled).
- QA groomer: three give-backs recorded (penalty 0), one stopped job.
- QA walker: one give-back recorded (penalty 0).
- No charges or refunds were created.

## Staging site and admin panel (tested later, 5 December night)

Site: https://wagandtails.in/yamato (a copy of the client's site, plugin 1.20.0, connected to the live test server). Admin login came from `docs/claude_secrets/.env`; one fake customer ("Browser Test", phone 9123400078) was used. The team's notification email and WhatsApp number are the owner's own.

| Check | Result |
|---|---|
| Plugin version and new screens present | 1.20.0, all new texts served |
| Admin panel menu, Refunds page | Load without errors; Refunds empty |
| Cancellation numbers in Apps and partners | All match the plan except **door wait = 15** (should be 20). Partner penalty = 0 |
| Website booking form: "Who should come?" | Works. Offered QA G. (the only groomer in Kanpur) |
| Booking made with QA G. chosen (WT-L19ETVK) | Confirmation page shows "Groomer you chose: QA G." |
| Arrival on the live server | Arrived as a direct request to QA G. (source Website, 10-minute window) |
| Desk card for that booking | "Waiting for chosen groomer" |
| Desk: assign QA G., then "Groomer gave it back" | Both work; the booking returns to "Finding groomer" |
| Desk cancel window | Customer/team switch, reason list and waiver list all present; cancelled with "Pet is unwell" + "Pet illness or death" waiver |
| After the cancel | Booking leaves the desk list and QA G. no longer sees it; Refunds page still empty (pay after service, nothing charged) |
| New "nobody accepted" timer | Old QA bookings on the desk already show "No groomer: call the customer to agree a new time" |

Test data on staging: booking WT-L19ETVK (cancelled), fake customer Browser Test.

## App and panel round trips (5 December night)

Run against the live test server and the staging panel, with app steps done through the API the apps use (not by tapping the phone screens).

| Round | Result |
|---|---|
| Round 1 | 21 passed, 7 failed. All 7 were test-script problems (confirm buttons need two taps, wrong notification matched, refund amount included owed charges), not app faults |
| Round 2 | 16 of 16 passed |

Covered: app booking shows on the desk as "via App"; desk assigns the groomer and the partner and customer apps follow; "on the way" shows on the desk; groomer gives the job back (customer told "Finding you another groomer", desk shows "Released by groomer", penalty 0); desk cancel at the customer's request inside 12 hours creates a Rs 300 owed charge; groomer stops the job, desk closes it with a Rs 400 charge; waiving both charges notifies the customer ("A charge was removed"); online payment (mock) then free cancel gives a Rs 1,600 refund, approved in the panel, customer told "Your refund is on its way"; door wait of 20 on staging shows in the policy text.

Not covered: tapping these steps on the phone screens, store order cancel, real Razorpay refunds, the full no-show finish, a second walker taking a released walk.

Extra test data on the live test server and staging: bookings WT-L26Z42S, WT-L2CESNX, WT-L2EOCZD, WT-L2QI5ME (all cancelled or closed, charges waived, refund approved with the mock provider). Delete before launch.

## New customer build check (6 December, 12:40 am)

Build 57f8425b (commit 2b331d2) installed on the emulator and checked as the QA customer: the "Find Instantly" hint, the note under a chosen partner, the waiting screen for a chosen partner, the cancel box on the waiting screen, and the receipt of a cancelled unpaid booking (shows "Total", no "pending") all show the new wording. Test booking #939DC470 was cancelled for free.

Old QA bookings still open on the QA customer (delete before launch): grooming 302b6e5c, d973e0ec, 691a88c7, ee954338 (all "needs partner", dates 29 Nov to 4 Dec) and a walk b43e911d stuck on "partner on the way" since 30 Nov. The walk shows as a card on the customer home screen.

## Full UI pass (6 December, 12:40 am to 2:00 am)

Both apps tapped through on the emulator (new customer build 57f8425b, partner build f790cbf8) against the live test server, with the staging site and desk driven in a browser.

Passed at screen level: customer sign-in state, home, pets, bookings (Upcoming, Past, day filter, details, receipt, timeline, review), grooming booking with Find Instantly and Choose Partner, walk booking (now, pay after), live walk screen, cancel sheet with a groomer assigned inside 12 hours (shows Rs 300 added to next booking, nothing to pay now), all Account screens, Store browse, cart and checkout (order not placed); partner claim, on the way, arrive, before-photo, wrong start code refused, right code, checklist, after-photo, cash and UPI confirmation, end code, slide to complete (grooming and walk), Earnings, Schedule, Store, all Account screens; website booking at phone size (390 px wide) with no sideways overflow; every admin panel page loads (Settings and the import page skipped on purpose); the desk shows the app job as Completed, Paid, Cash.

Gaps found:
1. **"Details" on an open job always fails** in the partner app ("Could not load this job"). The server only lets a partner open a booking once it is theirs. It has been like this since the first commit. The card already shows the data, so the button should go.
2. Minor: wrong-code alert repeats "Incorrect code" as both title and message; the review button still says "Rate & Review" after reviewing (opens a read-only thanks screen).

Test data from this pass (all cancelled or finished): booking WT-L7BBR2Y (done, review given), walk ddda3630 (done), WT-L9BHOS9 and WT-L8XMSF3 (cancelled from the desk with waiver), old stuck grooming bookings cancelled. Still open: the 30 Nov walk b43e911d stuck on "on the way" (also still listed under the QA walker's jobs).

## Fixes and extra tests (6 December, 2 am to 3:20 am)

Fixed in code (not yet committed): the partner's open-job card no longer has the dead "Details" button; the customer's booking screen shows "You rated this visit N out of 5" once reviewed; the Past list is ordered by when each booking ended and the day filter uses the same time; the partner's Jobs screen sends the phone's location when it opens, so the "km" on job cards is current. Needs a VPS deploy (Past order) and new app builds (the rest).

Tested after the fixes (quick test builds of both apps on the emulator, live test server):

| Check | Result |
|---|---|
| "Rate & Review" after reviewing | Turns into "You rated this visit 5 out of 5. Thank you!" as soon as you return to the booking |
| Partner open-job card | Only Decline and Accept (direct request) or Claim job; no Details |
| "Requested for you" tag | Shown on a walk the customer reserved for that walker. The earlier note saying it was missing was wrong |
| Chosen walker declines | Customer gets "Partner unavailable", the request opens to everyone, home shows "Still looking for a walker", cancel is free |
| Walker gives a walk back, second walker takes it | Works (automated test on the local stack with two walkers, 8 of 8): the second walker takes it, the customer is told, the first walker cannot take it back |
| Distances on job cards | Now follow the phone's location (83 km became 1.0 km when the location was Lucknow) |
| No-show finish | After the door timer: the three steps tick off, "Customer not available" ends the visit, the customer gets "We could not reach you" with the Rs 350 fee, the desk card says "Customer not available after 21 minutes", the panel shows the charge and the waive works |
| Automated suites | cancel-partner-side, group1, website-choose and walk-handover: 39 of 39 pass |
| Push messages | Arrive on the emulator while the apps are in the background ("Walk Complete", "Partner unavailable") |

**Found, not fixed (needs your decision):** the partner app shares its location only while it is on screen. With the app in the background (Google Maps opened from the navigation screen, or the phone locked) the server stops getting positions and the customer's live map freezes; it catches up when the partner returns. Fixing it needs Android background location with a foreground service, a new native build, and a Google Play background-location declaration.

Minor: after switching partner accounts on one phone, the Jobs screen keeps the previous account's Grooming or Walking tab; the wrong-code alert repeats "Incorrect code" in both title and message.

Real-phone things the emulator cannot show are in docs/qa-real-phone-checklist.md.

Test data from this pass: booking WT-LCLCATT (cancelled, charge waived), walk 026CB3C9 (cancelled), WT-L7BBR2Y (done, reviewed), plus those listed above. The 30 Nov walk b43e911d is still stuck on "on the way".
