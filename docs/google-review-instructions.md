# Sign-in instructions for Google's app reviewers

Paste these into Play Console, App content, App access ("All or some functionality is restricted"), one set per app.
Each instruction text is under 500 characters. The 6-digit codes are not written here on purpose. To see them, run on the VPS:

```
grep -E '^REVIEW_(LOGIN|PARTNER)_CODE=' /opt/wag/app/apps/api/.env
```

## Customer app

- **Instruction name:** Test customer login
- **Username / phone number:** 6000000001
- **Password:** the REVIEW_LOGIN_CODE value
- **Any other instructions:**

> Tap "Log in", enter 6000000001 and tap "Log in with phone number". On the next screen enter the 6-digit code given as the password. No WhatsApp message is sent to this test number; the code is fixed and does not expire. To test a booking, choose Grooming, a package, date and time, then pay after the service. Please do not pay online: payments are real. To delete an account: Account, Delete my account.

## Partner app

- **Instruction name:** Test partner login
- **Username / phone number:** 6000000002
- **Password:** the REVIEW_PARTNER_CODE value
- **Any other instructions:**

> Enter 6000000002 and tap "Log in with phone number". Enter the 6-digit code given as the password. No message is sent; the code is fixed. IMPORTANT: on the Jobs tab, first tap the "Offline" bar so it says "Online". Jobs are hidden while offline. A test job then appears under "Open jobs"; tap "Claim job". The customer's start and end codes are shown in our customer app on the same booking (login 6000000001). Live location is shared with a customer only during an active job.

## Before you press submit

1. If the test data was cleared, create both test accounts again (DATA-SAFETY.md, step E2).
2. In the customer app, sign in as the test customer and book one grooming in **Lucknow**, a few days ahead, paying after the service. Without it the partner app has no job to show. Make a new one if its date passes before the review ends.
3. Sign in to the partner app as the test partner, switch to **Online** and check that the job is listed. Do not claim it.
4. The partner reviewer needs the customer login too, for the start and end codes: give the customer code in the partner app's form as a second instruction ("Test customer login").
