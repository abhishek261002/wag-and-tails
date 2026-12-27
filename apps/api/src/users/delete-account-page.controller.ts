import { Controller, Get, Header } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';

// The public "how to delete your account" page Google Play asks for. It is served by the API, at /delete-account (no
// api/v1), so it can be opened without signing in and does not depend on which website the server is connected to.
const PAGE = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Delete your Wag &amp; Tails account</title>
<style>
body{margin:0;background:#FBF7F2;color:#2B1A10;font:16px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
header{background:#4A1E0B;color:#fff;padding:20px}header b{font-size:20px}
main{max-width:640px;margin:0 auto;padding:24px 20px 48px}h1{font-size:26px;line-height:1.25;margin:8px 0 12px}h2{font-size:18px;margin:28px 0 6px}
a{color:#4A1E0B;font-weight:600}ol,ul{padding-left:22px;margin:6px 0}
</style></head><body>
<header><b>Wag &amp; Tails</b></header>
<main>
<h1>Delete your account</h1>
<p>You can delete your Wag &amp; Tails account at any time. It is removed straight away and cannot be brought back.</p>
<h2>In the app</h2>
<ol><li>Open the Wag &amp; Tails app and go to <strong>Account</strong>.</li><li>Tap <strong>Delete my account</strong>.</li><li>Type DELETE and confirm.</li></ol>
<h2>If you no longer have the app</h2>
<p>Email <a href="mailto:info@wagandtails.in?subject=Delete%20my%20account">info@wagandtails.in</a> with your registered mobile number. We will confirm it is you and delete the account.</p>
<h2>Groomers and walkers (Wag &amp; Tails Partner app)</h2>
<p>Open the Partner app, go to <strong>Account</strong> and tap <strong>Delete my account</strong>. Your request goes to our team, who settle any open jobs and payments with you and then delete the account, including your Aadhaar number, card photos and tool photos. You can also email us as above.</p>
<h2>What is deleted</h2>
<p>Your name, mobile number, email, photos, saved addresses, pets and their health records, messages, notifications, reward points and login.</p>
<h2>What we keep</h2>
<p>Records of past bookings, orders, payments and complaints, which we need for tax, refunds and the law. They are not used for anything else.</p>
<p>If a visit or a delivery is still under way, finish or cancel it first.</p>
</main></body></html>`;

@ApiExcludeController()
@Controller('delete-account')
export class DeleteAccountPageController {
  @Get()
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header('Cache-Control', 'public, max-age=3600')
  page() {
    return PAGE;
  }
}
