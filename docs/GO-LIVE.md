# Going live

What it takes to run Purity for a real dental practice, in order. Steps 1 to 5 get people signed in. Prices were checked on 28 December 2026.

## Before any real patient is added

These need a person, not code. Until they are done, use made-up patients only.

- [ ] **Signed agreements.** US practices need a Business Associate Agreement (BAA) with every company that stores or carries patient information: the database host, the app host and the email provider.
- [ ] **HIPAA review.** Someone qualified checks the setup and does the practice's risk assessment. The app has the technical side (roles, activity log, automatic sign-out, encrypted connections), but software alone doesn't make a practice compliant.
- [ ] **Privacy notice.** The practice supplies its own Notice of Privacy Practices. The app doesn't include one.
- [ ] **Private code.** Both GitHub repositories are public. Make them private.

## 1. Database

**Only want a demo with made-up patients?** Let Vercel make the database: open the project, then Storage, then Create Database, then Neon. Pick the free plan, connect it for Production only and leave the name prefix empty. If the project already has a `DATABASE_URL`, delete that first. Deploy again and go to step 4. Never put real patients in it: it has no BAA.

Any hosted Postgres 16 or newer works. Neon is a good fit: its Scale plan is pay-as-you-go and includes a BAA you accept yourself.

1. Create a project in the region closest to the practice.
2. Turn on HIPAA for the organization, accept the BAA, then turn it on for the project. This can't be undone for a project.
3. Keep both addresses: the **pooled** one for the app, and the **direct** one for updating tables.
4. Turn on point-in-time restore, and set how many days it keeps.

Treat these addresses like the practice's master key. Never put them in chat, email or the code.

## 2. App settings

In Vercel, open the project, then Settings, then Environment Variables. For each one, tick **Production only**, so test versions never touch real records.

| Name | Value | Needed |
| --- | --- | --- |
| `DATABASE_URL` | The pooled database address | Yes |
| `DIRECT_DATABASE_URL` | The direct database address | Yes, if the main one is pooled. Not when Vercel made the database |
| `NEXT_PUBLIC_APP_URL` | The address people open, such as `https://portal.example.com` | Yes |
| `CRON_SECRET` | Long random text (see below) | Yes, for daily reminders |
| `SMTP_URL` and `EMAIL_FROM` | See step 6 | For email |
| `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` | See step 7 | For online payments |

To make the random text:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

For real patients, Vercel needs the Pro plan with its HIPAA add-on, which is $350 a month. The free plan can't sign a BAA. Under Settings, then Functions, pick the region nearest the database.

## 3. Deploy

Deploy again after saving the settings. The build updates the database tables first, and stops without touching the live site if that fails.

Then open `<your address>/api/health`. It should say `"database":"ok"`.

## 4. Create the practice

On your own computer, in the project folder. This asks for the database address without showing it or saving it in your history:

```bash
read -rs "DATABASE_URL?Paste the direct database address, then press Return: " && export DATABASE_URL
```

```bash
npm run practice:create
```

It asks for the practice's name, time zone, admin and app address, then prints a link. Give it to the admin only. They choose their own password, so nobody else ever knows it.

When you finish:

```bash
unset DATABASE_URL
```

If the admin loses the link before email is connected, run the first command again, then `npm run practice:create -- --new-link`.

**Never load the sample data here.** The app refuses to, because those sign-ins share a password that is written in the code.

## 5. The admin's first day

The admin's home page shows a checklist: phone and address, services and prices, clinicians, front desk, email and payments. Also:

- Set opening hours and closed days under Practice. Public holidays are open for online booking until they are added as closed days.
- Check each person's permissions under Staff.

## 6. Email

Email carries reminders, invitations and password links. Without it the app still works, and staff copy the links by hand.

1. Choose a provider that signs a BAA. Paubox includes one. Amazon SES is covered by the AWS BAA.
2. Verify the practice's domain with them, so emails don't land in spam.
3. Set `SMTP_URL` (such as `smtps://user:password@smtp.example.com:465`) and `EMAIL_FROM` (such as `Bright Smile Dental <no-reply@example.com>`), then deploy again.
4. On the sign-in page, use "Forgot your password?" and check that the email arrives.

Emails never mention treatment, balances or message text. The app refuses to use a mail server that doesn't encrypt.

## 7. Online payments

1. Open a Stripe account in the practice's name and finish its checks.
2. Add a webhook to `<your address>/api/stripe/webhook` for the event `checkout.session.completed`.
3. Set `STRIPE_SECRET_KEY` and the webhook's signing secret as `STRIPE_WEBHOOK_SECRET`, then deploy again.
4. Pay one small real bill, check that it shows as paid, then refund it.

Stripe doesn't sign a BAA, so the app sends it only an invoice number and an amount. Don't add patient names or treatments in Stripe.

**Refunds are made in Stripe.** The app doesn't change a bill when a refund happens there.

## 8. Final check

With a made-up patient, on the live site:

- [ ] Register them, send the invitation and sign in as them on a phone.
- [ ] Book a visit, check it in and finish it.
- [ ] Log treatment, send the bill and take a payment.
- [ ] Sign in as each role and check that they see only what they should.
- [ ] Look at the activity log.
- [ ] Archive the made-up patient.

## Looking after it

- **Watch it.** Point an uptime checker at `/api/health`. It answers with an error when the database is down.
- **Find problems.** When someone is told "please try again", the reason is in Vercel's logs. The app writes no patient details there, but page addresses are logged too, and a patient search can hold a name. Give log access only to people who may see patient records.
- **Practise a restore.** Before opening, and twice a year, restore a backup to a new database and check that it opens.
- **When someone leaves,** deactivate them under Staff. They are signed out at once.
- **Daily job.** It runs at 14:00 UTC, emails tomorrow's patients and marks late bills. Vercel lists each run under Cron Jobs.

## What it doesn't do yet

Tell the practice before they sign up:

- No 2-step sign-in. It is strongly recommended for a medical system, and should come next.
- No insurance claims. Insurance amounts are typed in by hand.
- No text messages. Reminders go by email.
- No part payments. Each bill is paid in full.
- No importing from another system.
- Files are limited to 4 MB, so large X-ray files need shrinking first.
