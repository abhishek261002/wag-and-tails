# UX analysis of both apps (7 December 2026)

Pick items by number (for example "fix P1, P2, P6 and C2"). Anything marked **Design** gets PNG previews before it is built. Nothing below has been changed yet.

## What I looked at, and what I did not
- **Partner app, live on the emulator:** Jobs, Schedule, Store, Earnings, Account, Working hours (with the new wheel), and the sign-in screen.
- **Customer app, live on the emulator:** welcome and sign-in, and the login-code screen. The emulator was too slow during the test runs to get further into the customer app, so for its booking, walk and store screens I used the captures from 1 December plus the code.
- **Code scan of all ~100 screens in both apps:** text sizes, blocking pop-ups, colours, accessibility labels.
- **Website My account** (with the new booking page), in a browser.
- The earlier audit of 30 November ([ux-audit.md](ux-audit.md)) is not repeated; its round 1 is built and most of the rest is still open.

**Not covered:** a tap-through of every customer-app screen on a real device. If you want that, it needs a quiet 30 minutes on the emulator.

## What is already good
- One colour and type system everywhere: only 14 hard-coded colours in ~100 screens.
- Most buttons are labelled for screen readers (366 labels and roles for 339 touchables).
- Loading, empty and error states exist on the main lists.
- The booking and checkout screens in the customer app are clean and consistent: cards, one clear primary button, price always visible at the bottom.

## Partner app

| # | Severity | Where | What I saw | Suggested fix | Size |
|---|---|---|---|---|---|
| P1 | **Major** | Earnings | The screen opens with what the partner **owes** (commission and a "Pay now" button), then eight money figures. The same ₹324 appears twice ("Payout pending" and "Company owes you"). A partner cannot tell at a glance what they earned. | Lead with one "Your earnings" card (earned, payout pending). Put "Commission you owe" below it, in plain words. Merge the duplicate figure. **Design** | M |
| P2 | Medium | Schedule | Cancelled bookings look exactly like active ones, and the first card under "Today" is a cancelled job. | Hide cancelled by default with a "Show cancelled (3)" switch; show how many active jobs each day has. | S |
| P3 | Medium | Many screens | 162 pop-ups from the phone (Alert) in 58 files. About six are just "Saved" messages that stop the user and need a tap (Working hours, Service city, Aadhaar, pet profile, review). | Replace success pop-ups with a short message at the bottom and go back on their own. Keep pop-ups for real questions. | M |
| P4 | Medium | Many screens | 96 text styles are smaller than 12 pixels, in 50 files. Many partners are older and read in sunlight. | Nothing below 12 (the small capital-letter labels may stay at 11). | M |
| P5 | Medium | Store | "3 sizes" is an orange tappable link on some cards and plain grey text on others. Long product names are cut mid-sentence, with website wording like "– Buy…". Photo backgrounds differ (some have a grey shadow). | One style for "choose size"; clean product names; the same photo frame for all. | S |
| P6 | Medium | Account | The new brown profile card and tiles are rounded cards, but the menu below is flat full-width rows. Two styles on one screen. | Put the menu groups in rounded cards to match the header. **Design** | S |
| P7 | Medium | Navigation | The turn arrows and the sound button are emoji (⬆️ ⬅️ 🔊), the only emoji left in the app. They look different on every phone. | Use the app's own arrow icons. **Design** | S |
| P8 | Polish | Jobs | When idle, two tall empty pictures take most of the screen. | One small line for each ("No open jobs right now"). | S |
| P9 | Polish | Tab titles | The title position and the section labels do not line up on Schedule, Earnings and Account (a few pixels, but noticeable when switching tabs). | One shared header spacing. | S |
| P10 | Polish | Sign-in | The email box shows a real partner's address as its example (ritika@wagpartner.in). | Use a neutral example. | S |
| P11 | Decision | Tab bar | "Store" has the middle tab of a work app. Partners spend their day in Jobs, Schedule and Earnings. | Keep, or move Store under Account. Your call. | S |

## Customer app

| # | Severity | Where | What I saw | Suggested fix | Size |
|---|---|---|---|---|---|
| C1 | **Major, known** | Login code | A blue "Dev OTP: 810942" box shows the code on screen. | Already on the go-live list: it goes away when SMS is switched on. | L (client) |
| C2 | Medium | Book grooming, package | All three packages say "3 services included" and need a tap on "View services" to tell them apart. | Show the first two or three included items on each card, or what the bigger packages add. **Design** | M |
| C3 | Medium | Many screens | The same pop-up and small-text issues as the partner app (P3, P4). Most small text is on Home (8 places), pet screens and the store. | Same fixes. | M |
| C4 | Polish | Welcome | "Welcome to Wag & Tails, your pet care service provider" is generic. | One line about what the app does, for example "Groomers and walkers who come to your home." | S |
| C5 | Polish | Sign-in | After typing the 6 digits the screen keeps the number pad open over the lower half, so the "Resend" line sits close to the keys. | Dismiss the keypad when the code is complete. | S |

## Website (My account)

| # | Severity | What I saw | Suggested fix | Size |
|---|---|---|---|---|
| W1 | Medium | The page opens with a long "My details" form, so "My bookings", the thing people come back for, starts about 1,200 pixels down. | Put My bookings first (with the live booking on top) and fold My details into a collapsed section. **Design** | M |
| W2 | Polish | The app prompt sits above everything, even for people who already use the app. | Show it only until the first app login (the backend knows), or after the bookings list. | S |

## Suggested order
1. **Quick wins, no design needed:** P2, P3 (the six "Saved" pop-ups first), P8, P9, P10, C4, C5, W2.
2. **Real improvements, PNGs first:** P1, P6, P7, C2, W1.
3. **A sweep:** P4 and the same for the customer app (all text 12 or larger).
4. **Your decision:** P11.
