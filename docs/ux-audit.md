# Wag & Tails app audit (30 November 2026)

Both apps, every screen. **Round 1 is built (30 November): A1, A2, A5, B1 to B9, C1, C2, C3, C5 and C7.** The tables below describe the app as it was audited; nothing else in this list has been changed. Pick the items you want by their number (for example "fix A1 to A9 and C3"). Anything marked **Design** gets PNG previews before it is built.

**How it was checked:** I read the code of every screen in both apps. The store, cart, checkout, order page, add-address, sign-in and partner job screens were also used on the Android emulator against a copy of the system running on this PC. Findings elsewhere come from the code. **Not checked:** a real phone, iPhone, real payments, real SMS.

**Size:** S = about an hour or less, M = a few hours, L = a day or more.

## A. Fix before launch

| No. | App | Problem | Suggested fix | Size |
|---|---|---|---|---|
| A1 | Both | **Order history cannot be opened.** The "My Orders" screen exists but nothing links to it. After leaving a new order's page, it cannot be found again. Tapping an order update notification does not open the order either. | Add "My orders" in Account and in the Store; open the order from its notification. | S |
| A2 | Partner | **"Contact staff" on the waiting-for-approval screen calls a made-up number** (+91 12345 67890). | Use the real support number. | S |
| A3 | Both | **No way to delete an account.** Google Play requires this inside the app, plus a web link. | Add "Delete my account" with a confirmation; decide what happens to past bookings and orders. | M |
| A4 | Customer | On the sign-in screen, **"Terms of Service" and "Privacy Policy" do nothing**. The privacy text also leaves out camera and photo use, Aadhaar (partners) and that Dr. Woof questions go to an AI service. | Make the links work. The client must supply or approve the final legal text. | S + client |
| A5 | Both | **Only Kanpur, Lucknow and Delhi can be chosen** when a partner signs up or changes city. Customer sign-up lists the same three plus "Other". | Use the website's current list of cities. | M |
| A6 | Partner | Earnings says payouts go to "your registered bank account", but **there is nowhere to enter bank or UPI details**. The panel shows "No bank details". | Add a payout details screen (the server already accepts bank details). | M |
| A7 | Customer | **A walk is booked without showing the price or payment method.** "Find a Walker Now" creates it straight away. | Show a summary with price and payment before booking. **Design** | M |
| A8 | Customer | Grooming with online payment: if payment fails or is closed, the app says "Booking Failed", **but the booking already exists**. Trying again makes a second one. This matters as soon as real payments are on. | Say the booking is saved, with "Pay now", as store orders do. | M |
| A9 | Both | Login codes and online payments are **still simulated**; the code is printed on screen. | Already on the client's go-live list. | L + client |

## B. Wrong or misleading information

| No. | App | Problem | Suggested fix | Size |
|---|---|---|---|---|
| B1 | Customer | If a booking cannot load, the screen shows **"Booking Confirmed!"** anyway. | Show loading, then an error with "Try again". | S |
| B2 | Customer | Live walk: shows **"accepted! Getting ready" before anything has loaded**, shows a cancelled walk as "Walk in progress", and shows **5.0 stars for a walker with no rating**. No Back button. | Correct the states, show "New", add Back and Call. | S |
| B3 | Customer | Booking screen says "Partner Assigned!" even when the partner has arrived. Walks say "groomer" in places. | Title follows the real status. | S |
| B4 | Customer | Account shows **"Offers 0" always**; the "Alerts" tile is empty. | Show real numbers or remove them. | S |
| B5 | Customer | Help says store orders arrive "within **Bengaluru**". | Use the real delivery promise (ask the client). | S |
| B6 | Both | While loading, or with no connection, lists claim there is nothing: "No dogs added yet", "No saved addresses", "No orders yet", "No reviews yet", "No open jobs right now". | One shared loading and "Could not load, try again" state. | M |
| B7 | Customer | The walk search says **"No walkers available" after 45 seconds**, although the server is still searching. | Say it is still searching, with "Cancel request". | S |
| B8 | Customer | "Walk now: nearest partner in about 10 min" is fixed text, not a real estimate. | Remove it. | S |
| B9 | Customer | Adding a pet **pre-selects Male and Neutered: Yes**; rating a finished walk pre-selects 5 stars. Wrong details get saved without anyone choosing them. | Start with nothing selected. | S |
| B10 | Partner | Partner terms state a fixed 20% fee, but each partner's percentage can differ. | Client to confirm the wording. | S + client |

## C. Dead ends and lost work

| No. | App | Problem | Suggested fix | Size |
|---|---|---|---|---|
| C1 | Both | Booking details, product, order, edit pet and partner job pages can **stay on "Loading…" forever, with no Back button**. | Back button, error message and "Try again" on all of them. | M |
| C2 | Customer | "Fetching your partner…" has **no way to cancel**. | Add "Cancel booking". | S |
| C3 | Customer | The Bookings list **drops older bookings you scrolled to every 15 seconds**. | Refresh without resetting the list. | S |
| C4 | Both | On customer sign-up, add pet and partner sign-up, the **phone's Back button leaves the whole form** and everything typed is lost. | Back goes one step; ask before leaving. | S |
| C5 | Customer | Adding a pet in the middle of a booking **sends you to Home**. | Return to where you were. | S |
| C6 | Partner | After-photos and ticked checklist items are **lost if the partner leaves the job screen** or the app closes. | Save them as they are made. | M |
| C7 | Partner | The waiting-for-approval screen has **no "Check again"**. An approved partner must restart the app. | Add it, and check when the app returns to the screen. | S |
| C8 | Partner | **No "Forgot password".** A partner who forgets it is locked out. | Reset by code to their phone or email. Needs A9 first. | M |

## D. Things people expect that are missing

| No. | App | Missing | Size |
|---|---|---|---|
| D1 | Customer | **Edit a saved address** or set the default. Only delete exists, yet booking asks you to fix a pincode there. | M |
| D2 | Customer | Change a pet's **photo, sex, date of birth, coat or neutered** after adding it. | M |
| D3 | Partner | Edit name, phone or photo; change password. | M |
| D4 | Customer | **Call partner** button on booking details. | S |
| D5 | Both | Order page: product photos, tap to open a product, **Help with this order**, cancel before dispatch, "Order again". | M |
| D6 | Both | Chat: show who you are talking to, tap a photo to enlarge it, say when a message did not send. | S |
| D7 | Customer | Fill in the login code from SMS and continue automatically (needs real SMS). | S |
| D8 | Customer | Deleting a vaccination record only works by pressing and holding, which nobody will find. | S |

## E. Look and consistency

| No. | App | Problem | Size |
|---|---|---|---|
| E1 | Customer | **Grooming and walk screens still use the old address list, coupon box and payment buttons.** Reuse the new checkout parts so the app feels like one product. **Design** | L |
| E2 | Both | Store cards show only the lowest price for products with several sizes. Show "From ₹220", or let "+ Cart" ask which size. **Design** | M |
| E3 | Both | Money is written differently across screens (₹1359.2 in places, ₹1,359.20 in cart and checkout). | M |
| E4 | Both | Raw system words are shown: "placed", "pending", "cash after service", "partner on the way". | S |
| E5 | Partner | Schedule lists **old finished jobs first**; today's work is at the bottom. | S |
| E6 | Partner | Sign-in boxes show an example email and dots that look already filled in. | S |
| E7 | Both | The order page repeats the size ("Shampoo - 100 ml" followed by "100 ml"). | S |
| E8 | Customer | Booking grooming takes many screens and shows progress only on the first. A clear step bar would help; merging add-ons and the note would shorten it. **Design** | M |
| E9 | Customer | The strip of active bookings on Home slides by itself, so a tap can open the wrong booking. | S |
| E10 | Partner | Working hours accept an end time earlier than the start. | S |
| E11 | Customer | "Sign up" and "Log in" tabs do exactly the same thing. | S |
| E12 | Both | Leftover screens nothing links to (an old walk search screen, a second partner walk screen that only one reminder opens, documents and service radius) should be removed or merged. | M |

## F. Decisions for you or the client

- Customer sign-up **requires a pet** before the app can be seen. Many people want to look around or shop first. Should "Add a pet later" be allowed?
- "Our vets" is only a "coming soon" page. Keep it, or hide it until there are vets?
- The groomer's checklist shows each package's service list exactly as typed on the website. A line such as "Everything in Standard" appears as one task. Ask the client to list the actual services in each package.

## Suggested order

1. **First round (mostly small, biggest effect):** A1, A2, A5, B1 to B9, C1 to C3, C5, C7.
2. **Before the Play Store:** A3, A4, A6, A8, A9, C8.
3. **Second round:** C4, C6, D1 to D8, E3 to E7, E9 to E11.
4. **Design work, previews first:** A7, E1, E2, E8.

Build the new apps **once, after** the rounds you approve.
