# WhatsApp templates for cancellations and refunds (C12)

WhatsApp messages need templates approved by Meta, made by hand in the client's Meta Business account. Until they exist, these messages go as an app notification (and an email where the customer has one). Create each as a **Utility** template in English. Variables are written {{1}}, {{2}}.

| # | Name | Message | Variables |
|---|---|---|---|
| 1 | `cancel_late_fee_kept` | Hi {{1}}, your booking {{2}} is cancelled. A cancellation charge of ₹{{3}} applies and ₹{{4}} will be refunded after our team approves it. Payment will be credited to the original payment method within 7-10 days. | name, booking, fee, refund |
| 2 | `cancel_late_fee_next` | Hi {{1}}, your booking {{2}} is cancelled. A cancellation charge of ₹{{3}} will be added to your next booking. | name, booking, fee |
| 3 | `cancel_free_refund` | Hi {{1}}, your booking {{2}} is cancelled free of charge. ₹{{3}} will be refunded after our team approves it. Payment will be credited to the original payment method within 7-10 days. | name, booking, refund |
| 4 | `refund_approved` | Hi {{1}}, your refund of ₹{{2}} for {{3}} is approved. It will reach your original payment method within 7-10 days. | name, amount, booking |
| 5 | `refund_upi_sent` | Hi {{1}}, we sent ₹{{2}} to you by UPI for {{3}}. Reference {{4}}. | name, amount, booking, UPI ref |
| 6 | `partner_withdrew` | Hi {{1}}, we are sorry, the groomer you chose cannot make it for {{2}}. Open the Wag & Tails app to find someone else, pick a new time, or cancel with a full refund. | name, booking |
| 6b | `partner_changed_finding_another` | Hi {{1}}, your groomer for {{2}} had to step back. We are already finding another one, and your time slot has not changed. | name, booking |
| 7 | `no_partner_found` | Hi {{1}}, we are still finding a {{2}} for your booking {{3}}. We will keep trying and call you if we need to agree a new time. | name, groomer or walker, booking |
| 8 | `walk_closed_no_walker` | Hi {{1}}, sorry, no walker was free for {{2}}. Nothing was charged. Please book another time. | name, pet |
| 9 | `visit_ended_unavailable` | Hi {{1}}, your partner waited {{2}} minutes and could not reach you, so the visit has ended. {{3}} | name, minutes, what happens (refund or fee text) |
| 10 | `service_stopped` | Hi {{1}}, the service for {{2}} was stopped. {{3}} | name, pet, charge or refund text |
| 11 | `charge_waived` | Hi {{1}}, we removed the ₹{{2}} charge from your account. | name, amount |
| 12 | `order_cancelled` | Hi {{1}}, your order {{2}} is cancelled. {{3}} | name, order, refund text |

Notes
- Templates 1 to 3 and 12 replace the single "cancelled" message the website sends today when the desk cancels; templates 4 onwards are new.
- Meta usually approves Utility templates within a day. Names must match exactly when the plugin is connected (a later step).
- Nothing here is sent by WhatsApp yet. Everything already reaches the customer by app notification.
