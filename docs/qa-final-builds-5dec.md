# QA of the final builds and the live test server (5 December 2026)

Tested the new customer and partner app builds (EAS preview builds a8c9b137 and f790cbf8) on an Android emulator against the live test server (api.wagandtails.in), with the QA customer (QABuddy) and the QA groomer and walker. The website admin panel and the staging booking form were not tested (the staging site needs a login that was not shared).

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

1. **Door wait is 15 minutes on the live server, the plan says 20.** The number comes from the plugin setting "wait at the door" saved on the connected site. Change it to 20 under Apps and partners, in the staging site and later the live one. Every other number the server uses matches the plan.
2. **Receipt on a cancelled booking said "You pay the partner ₹900, Status pending".** Fixed in the code afterwards (a cancelled, unpaid booking now shows "Total" and no pending status); needs the next app build.
3. **A Walk Now cannot be given back in the app.** It starts now, so the 5-hour rule always says "call the team". This follows the rule as written, but check that the client wants it.
4. **The partner's Open jobs card does not show that the customer chose that partner.** A chosen request looks the same as any other job.
5. **After a walker gives a walk back, the walk waits as "needs a partner".** I could not test a second walker accepting it, because there is only one QA walker.

Wording fixed in the code afterwards (needs the next app build): the "Find Instantly" hint, the note under a chosen partner, the waiting screen for a chosen partner, and the cancel box on the waiting screen.

## Not tested

- The WordPress admin panel (settings, Refunds page, desk) and the website booking form on staging. They need a staging login.
- Store order cancel (a test order might create a real WooCommerce order).
- Real Razorpay refunds.
- The full no-show end (waiting out the timer, photo, call the team). Finishing it would leave a ₹350 charge on the QA customer.

## Test data left on the live test server (delete before launch)

- QA customer +919000000101: grooming bookings 2b60b0e5 (cancelled), 73d98619 (cancelled), f30b6c17 (stopped); walks 9b30cb78, 91c30dc6, 56bb09e2 (all cancelled).
- QA groomer: three give-backs recorded (penalty 0), one stopped job.
- QA walker: one give-back recorded (penalty 0).
- No charges or refunds were created.
