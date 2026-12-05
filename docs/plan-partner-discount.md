# Partner-specific discount: plan (answers received 3 Dec 2026)

## Client answers
1. **Where is it calculated?** In the app and API, on top of the website's price.
2. **Stacking:** the partner discount stacks with coupons and with reward points.
3. **Who pays?** By default the partner pays all of it. The company can take a share (for example 10% total = 7% partner + 3% company). The split is set in the plugin panel. Default is 100% partner / 0% company.
4. **Pop-up:** the current "N% off" badge in the partner list is enough. No new pop-up.

## What exists today
- Plugin partner page, Money card: "Discounts for this partner" (percent, start/end days, capped by "Largest partner discount %", default 50). Customer sees "N% off this service" on the partner card.
- Walks: the discount is applied when a walker accepts (`CommissionService.applyClaimPricing` -> `priceBooking`).
- Grooming: **not applied**. The website prices grooming, and the plugin ignores negative extras, so the app cannot subtract anything itself. The badge is hidden for grooming on purpose.
- Rule today: discount and coupon never stack (bigger one wins), and the company pays for the discount (partner is paid on the full value).

## What changes

### Plugin (new version 1.19.0, you upload the zip)
- `quote` and `bookings` accept `partnerPct`. The plugin takes that % off the package subtotal first, then applies coupon and points on the reduced price (so they stack and the total never goes below zero).
- The booking record keeps `partnerDisc` (amount) and `partnerPct` so the desk, the invoice and the bill show a "Partner discount" line.
- Partner page, Money card: new field **"Partner pays __% of this discount"** on each discount (default 100) and a global default in settings.

### API
- `priceBooking`: coupon and partner discount stack. Partner share = full service value x (1 - commission) - the partner-funded part of the discount.
  - Example: Rs 1,000 service, 20% commission, 10% discount, partner pays 100%: customer pays Rs 900, partner gets Rs 700, company keeps Rs 200.
  - Same example with a 7% / 3% split: partner gets Rs 730, company keeps Rs 170.
- Grooming quote and booking creation pass the chosen partner's active discount to the plugin. "Find anyone" bookings keep the discount unknown until someone accepts, as walks do today.
- Cash-after-service: the commission the partner owes is still "collected amount minus partner share", so dues keep working.
- Walks use the same funding rule (partner pays by default). This changes today's walk behaviour, where the company pays.
- New fields on the booking: `partnerDiscountPartnerPct` (the partner-funded share), and the amount that comes out of the partner share.

### Customer app (needs PNG approval first)
- Review screen: a "Partner discount (10%)" row for grooming, shown with the coupon and points rows.
- Booking details and bill: same row.
- Partner card badge: stays as is. Now also shown for grooming.

### Partner app (needs PNG approval first)
- Job card and earnings: "Your discount: -Rs 100" line so the partner can see what was taken from their share.

## Open points for you
- Order of discounts: partner discount first, then coupon and points on the reduced price. (Recommended: it never over-discounts.)
- Walks: switch to "partner pays" too? Recommended yes, for one rule everywhere.
- Existing active walk discounts will start coming out of the partner's share after this ships.
