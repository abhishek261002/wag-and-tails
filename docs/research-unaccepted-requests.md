# How other services handle requests nobody has accepted

Researched 30 November 2026. Nothing in the apps was changed.

## How reliable each point is

- **Read:** I read the company's own page.
- **Search summary:** the page blocked my reader, or I only saw a search tool's summary of it. Check it before relying on it.
- **Not found:** I did not find it. That does not prove the service does not do it.

Several Uber pages are old (the driver pages are from 2023) or describe only one country or product. The Uber developer page describes its system for businesses that connect to Uber, which may differ from the Uber app.

## Are unfilled jobs kept open until the next day?

I found **no service that says it carries a job with a set time over to the next day**. I also found no page that says exactly when an unfilled job leaves the workers' list.

| Service | What it says about the end of an unfilled request | Reliability |
|---|---|---|
| Uber, ride now | "If no driver is found, the trip will enter a terminal state called no_drivers_available, meaning the trip ends and no further action will occur." No search duration given. | Read (developer page) |
| Uber, scheduled ride | "In the rare case a driver cannot be found, you'll be notified at the end of your selected time window." The pickup window is 10 minutes. | Read |
| Instawork (shift work) | "We'll continue to send notifications to qualified workers up until the shift start time." Removal time not stated. | Read |
| Airtasker (flexible tasks) | Unassigned tasks leave the list 7 days after the task's deadline. The summary said the page is about three years old. | Search summary |
| Rover (planned pet care) | A booking request expires after 72 hours without acceptance. | Search summary |

The two longer limits are for planned or flexible work, not "come now" requests.

## Bookings made for later

| Service | What it does | Reliability |
|---|---|---|
| Uber Reserve: who sees it | Drivers can see requests up to 7 days before, with pickup, drop and fare, in a Reservations list, and may accept early. | Read |
| Uber Reserve: customer | "When possible, a Driver Partner will accept your trip request prior to your pick-up time, you will be notified when they accept." A match is not guaranteed. | Read (guarantee: search summary) |
| Uber Reserve: worker commitment | UK driver page (2023): the driver must be online before pickup (40 minutes for UberX), or the booking is cancelled and given to another driver. The Australian page says 30 minutes. | Read |
| Lyft | Airport rides: $50 credit if no driver is matched 10 minutes after the pickup time. | Search summary |
| Instawork | Keeps notifying until start time, including when the shift is still empty 90 minutes before. The business can raise pay, move the start later, or cancel free. | Read |
| Urban Company | Assigns bookings into time slots that partners mark as available. Its blog says that under an older method, many orders were not accepted by any partner, which caused no-shows. Partners protested in 2024 that auto-assignment did not let them refuse jobs. | Search summary and news |

## Free cancellation while nobody has accepted

| Service | Rule | Reliability |
|---|---|---|
| Uber, scheduled ride | Change or cancel free at any point before being matched with a driver. | Read |
| Uber Reserve | Free up to 1 hour before. Later, a fee may apply. One help page says this is when a driver has been assigned; another says the rider pays if cancelling within the hour. | Read |
| Instawork | An unfilled shift can be cancelled with no fee. | Read |

**Wag & Tails today (from the code):** a grooming booking linked to the website cannot be cancelled in the app within the cut-off before the visit (3 hours by default, set in the plugin), or after the visit time, **even if no groomer has accepted it**. The app tells the customer to call or WhatsApp. App walks do not have this block.

## India: ride and home services

- **Tips to get matched faster:** the consumer protection authority (CCPA) fined Rapido and Ola ₹10 lakh each over prompts about tipping, and treated the prompts as a dark pattern. Namma Yatri removed its prompt. (Search summary of news reports.) Do not add an "add a tip to find someone faster" prompt without legal advice.
- **Instant home help (Urban Company InstaHelp, Snabbit, Pronto):** a comparison article dated October 2026 says none of the three has published what the customer sees when nobody is available. (Read; it is a third-party article.)
- **Zomato and Swiggy:** not found. I found nothing official about scheduled orders with no delivery partner.

## Not found anywhere

- How long a "come now" request searches before it gives up. No company I looked at publishes a figure, so **30 minutes is our own choice**.
- A warning to the customer **before** the booked time that nobody has accepted yet. The pages I could read tell the customer at or after the time, or do not say. The early warning proposed below is our own idea.
- How Wag! handles a walk nobody accepts. Its pages blocked my reader. Search results say walkers can browse open walk requests or be notified of them.

## What this means for Wag & Tails

| Rule proposed | Where it comes from |
|---|---|
| Show later bookings to eligible partners as soon as they are made | Similar to Uber Reserve |
| Never carry a timed job into the next day: close it | Fits what Uber states for rides; our own choice for walks |
| Keep alerting partners until the time | Similar to Instawork |
| Walk Now closes after 30 minutes | Our choice |
| Warn the customer 1 hour before a walk and 2 hours before a grooming | Our idea. We have no instant replacement to offer at the last minute, so the customer needs time to plan. |
| Free cancellation in the app while nobody has accepted, at any time | Uber scheduled rides and Instawork. Needs a change to the grooming cut-off, including the website side. |
| A walker who accepted a later walk confirms about 1 hour before; with no answer by 30 minutes before, it opens to others | Adapted from Uber Reserve's go-online rule. The times are our choice. |
| No tip prompts | The CCPA action in India |

## Sources

Read directly:
- [Uber: What is Uber Reserve (rider help)](https://help.uber.com/en/riders/article/what-is-uber-reserve?nodeId=ccb9a8da-9e44-4038-921f-0360bbabc518)
- [Uber: What is Uber Reserve (second help page)](https://help.uber.com/en/riders/article/what-is-uber-reserve?nodeId=ce72b9b3-e24c-453d-b770-ef0ac13cba1a)
- [Uber: Scheduling a ride in advance](https://help.uber.com/h/63165ec1-0910-409e-972f-0b8d8df1a605)
- [Uber developers: dispatch and cancellation](https://developer.uber.com/docs/guest-rides/guest-ride-api-build-guide/dispatch-and-cancellation)
- [Uber Reserve questions from drivers, Australia](https://www.uber.com/au/en/blog/faqs-about-uber-reserve/)
- [Uber Reserve for drivers, UK](https://www.uber.com/gb/en/blog/uber-reserve-for-drivers/)
- [Instawork: unfilled shifts close to start time](https://help.instawork.com/en/articles/10082544-what-to-do-when-you-have-unfilled-shifts-close-to-your-start-time)
- [Instawork: What happens if](https://help.instawork.com/en/articles/10114076-what-happens-if)
- [Digia: Urban Company, Snabbit and Pronto booking comparison](https://www.digia.tech/post/urban-company-vs-snabbit-vs-pronto-booking-journey-ux-comparison/)

Search summaries only:
- [Airtasker: expired tasks](https://support.airtasker.com/hc/en-us/articles/200956040-What-should-I-do-with-expired-tasks)
- [Rover: expired booking requests](https://support.rover.com/hc/en-us/articles/202838144-What-if-my-booking-request-expires)
- [Lyft: on-time pickup promise](https://www.lyft.com/blog/posts/our-on-time-pickup-promise)
- [Urban Company: service partner changes](https://medium.com/urban-company/urban-company-service-partner-enablement-45448efe5967)
- [Urban Company engineering: batching and matching](https://medium.com/uc-engineering/batching-matching-to-optimise-customer-partner-interactions-d7e44674c2ed)
- [YourStory: Urban Company partner protests](https://yourstory.com/2024/06/urban-company-acknowledges-grievances-sent-by-protesting-partners-in-bengaluru-plans-legal-action)
- [Wag!: dog walking](https://wagwalking.com/dog-walking)
- [Ackodrive: CCPA action on Rapido and Namma Yatri](https://ackodrive.com/news/consumer-watchdog-fines-rapido-10-lakh-warns-namma-yatri-for-dark-patterns-tipping-prompts/)
- [Telangana Today: CCPA fine on Ola](https://telanganatoday.com/ola-fined-rs-10-lakh-for-retaining-tip-feature-despite-ccpa-warning)
