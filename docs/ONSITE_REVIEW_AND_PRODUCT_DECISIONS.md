# Onsite review and Site View product decisions

Reviewed 29 Dec 2026. Sources: the [Play Store listing](https://play.google.com/store/apps/details?id=com.app.onsite&hl=en_IN&gl=IN) (about 90 "most relevant" user reviews read), [onsiteteams.com](https://www.onsiteteams.com/) and its [pricing page](https://www.onsiteteams.com/pricing). I did not install or use the Onsite app itself, so this covers what its users and its vendor say, not a hands-on test.

## 1. The short version

Onsite has already proved that Indian contractors will run sites from a phone. You will not beat it on feature count: it has RFQ, PO, GRN, RA bills, warehouse and payroll today.

You can beat it on **trust**. Its angriest reviews are not about missing features. They are about losing access to data, prices changing, numbers that do not match, and nobody answering.

> **Position Site View as the construction app that never holds your data hostage, and whose numbers always match.**

## 2. Onsite in numbers

| | |
|---|---|
| Play Store rating | 4.3 from 6.82K reviews (the vendor's pricing page says 4.7) |
| Downloads | 10 lakh+ |
| Last updated | 17 Dec 2026 |
| Entry price | ₹12,000 + GST per user per year, minimum 5 users, so **₹60,000 + GST a year** |
| Free trial | None. Guided demo only |
| Client portal | Enterprise only, on request (Enterprise starts at ₹12 lakh+ a year) |
| GPS attendance, Tally/Zoho | Enterprise, or a paid add-on |

## 3. What users praise (match this)

- Easy for site staff to learn.
- Labour, material and payments in one place.
- Fast entry of daily expenses and wages.
- One contractor reports running 18+ projects on it.

## 4. What users complain about, and what Site View does

| Complaint in reviews | Seen in | Site View's answer | Status |
|---|---|---|---|
| Data locked or threatened with deletion after a paywall | 2025, 2026 | Full export for the owner, always available. Policy: an expired plan becomes read-only, never locked | Export built. Billing not built |
| A party's balance shows nil while the project shows pending | 2025 | One ledger. Party, project and company totals are all calculated from the same rows | Built and tested |
| Reports have discrepancies, are scattered, cannot be printed | 2025 | One-page project report with print/PDF and CSV | Built |
| Does not work offline, timeouts | 2023 | Field entries save on the phone first, then sync. The app says which entries are still waiting | Built and tested |
| No voucher or transaction numbers | 2024 | Every expense, receipt and payment gets a number (EXP-0001, REC-0001, PAY-0001) | Built and tested |
| Worker lists are per project | 2022 | One worker library per company | Built and tested |
| Half day at one site, half at another confuses wages | 2023 | Attendance is per site per day and cannot exceed one day in total | Built and tested |
| "I don't have names, just 5 masons and 8 helpers" | 2022 | Headcount attendance, no names needed | Built |
| Opening balances missing | 2022 | Opening balance on every party | Built |
| Admins should not see client income | 2022 | Client receipts are a separate permission | Built and tested |
| Bill photos too compressed to read | 2024 | Bills are stored as uploaded, and PDFs are accepted | Built |
| Deleted payments, no recycle bin | 2021, 2022 | Money entries are voided, never deleted, with an audit log | Built and tested |
| Works badly on a laptop | 2021–2023 | One responsive app for phone, tablet and laptop | Built, checked at 375, 768 and 1280 px in Chrome |
| Machine hours, shuttering and rentals | 2022 | Hire register | Next |
| No help after purchase | 2023, 2025 | A business process, not a feature. See section 7 | Your decision |

## 5. What I changed in your brief, and why

1. **The client portal belongs in every plan.** Onsite sells it only to its largest customers. For a small contractor it wins the next job, and every homeowner who opens it sees your brand. It is your cheapest marketing channel.
2. **Workers and subcontractors do not get logins in version 1.** They are records that a supervisor manages. More logins would add support work before they add value.
3. **"Recorded" and "paid" are two different numbers everywhere**, as you asked. I added a third: "waiting for approval", which is never counted as cost. A delivered order stays set aside in the budget until its bill is approved, so "money left" never looks better than it is.
4. **Progress is weighted by stage.** Foundation is not worth the same as painting. Clients see only the progress you publish.
5. **AI comes later.** Voice reports and bill reading need paid services and real site data to be reliable. Alerts and the Assistant in version 1 are rules on the company's own records (section 10), and each one says why it appeared.
6. **Locomotive Scroll and GSAP scroll effects run only on the public page.** Inside the app, scrolling is native. Smooth-scroll libraries make long lists feel heavy on a ₹10,000 Android phone, and that is your supervisor's phone.
7. **React with Vite instead of Next.js.** You asked for React and a PWA. The app sits behind a login, so server rendering adds hosting cost with little benefit.

## 6. The brand

- **Promise:** Every project. Every rupee. Every update. Under control.
- **Signature:** the Site View building. It rises floor by floor with the project's real progress. Finished floors are solid, the current floor is orange, the rest is an outline. An owner reads it at a glance and a homeowner shares it.
- **Voice:** plain and short. "2 bills need your approval", never "Pending workflow items".
- **Three things to say in every sales meeting:**
  1. Your data is yours. Download all of it, any day.
  2. The numbers match, everywhere.
  3. Your client sees progress without calling you.

## 7. Decisions only you can make

- **Pricing.** One reviewer asked for a small plan at ₹500–1,000 for one or two projects. A flat price per company, rather than per user, would be a clear contrast with Onsite. Test it with your pilots before publishing it.
- **A written data promise.** Export any time, read-only after expiry, 90 days' notice for price changes. It costs little and answers their worst reviews directly.
- **A support promise.** For example, a WhatsApp reply within two working hours in Marathi, Hindi or English.

## 8. Known limits of this version

- **Marathi and Hindi cover every screen after sign-in, plus alerts and error messages.** The public page and the Excel/CSV downloads are still in English. What people type (names, notes, task titles) stays as typed. A native speaker should read `web/src/lib/words.ts` and `web/src/lib/i18n.ts` before launch.
- **Phone notifications are built, but not yet delivered to a real phone.** There are no SMS messages, and no automatic WhatsApp messages. Some Android phones stop notifications to save battery, so test on the phones your team uses.
- **Bill reading has not been tried on real bills.** Try 20 to 30 of your own, handwritten and Marathi ones included, and count the mistakes before you rely on it.
- **An owner who forgets their own password cannot reset it alone.** A full admin of your team resets it in the Super Admin panel. The owner can reset everyone else's.
- **Approvals and payments need a connection.** Field entries do not. This is on purpose: two people must not approve different things offline.
- **Site View records payments. It does not move money**, and it does not file GST returns.
- **Not yet tried on a real phone at a real site**, or with many companies at once.

## 9. After the pilot, in this order

Steps 1, 2, 5 and 6 are built, and the supplier rate comparison from step 8. The newer features are switched on per client: see [FEATURE_PLAN.md](FEATURE_PLAN.md). The numbers stay the same so earlier notes still match.

1. **Built.** Phone notifications: "attendance not marked", "3 bills to approve". Without them, people must remember to open the app.
2. **Built, off until set up.** Bill photo to filled bill, with a person checking every field. Needs a paid AI service, the owner's consent, and a monthly limit per company.
3. Labour records: printable muster roll, wage register and wage slip. The Labour Codes changed these formats, so an adviser must confirm them for Maharashtra.
4. Tally export, and GST split on bills.
5. **Built.** Hire register: JCB hours, shuttering, rentals with return dates.
6. **Built.** BOQ and quotations, then RA bills with retention and TDS for subcontractors.
7. MahaRERA quarterly report pack, only if pilot customers are developers and not contractors.
8. RFQ comparison, subcontractor login, and questions in plain words ("How much cement did Krishna Heights use?").

The first aim stays the same: 5 pilot companies that submit daily reports on at least 4 days a week without reminders. If they do not, more modules will not help, so switch on few features at first.

## 10. The Assistant: how it saves typing

Rules on the company's own records. No AI service is called, nothing costs extra, and nothing is saved until the person sends it.

| Repeated typing | What happens now |
|---|---|
| Attendance | "Same as 28 Dec" marks the last crew, except people who left or are at another site today |
| Daily report | Finished tasks, deliveries, late material and blocked work are filled in. Yesterday's plan is offered as taps, never assumed done |
| Material request | Low stock and regular orders are offered with the last quantity |
| Bill | Repeat bills in one tap, category from the supplier, warning when the same amount was entered before |
| Tasks | Usual jobs for the current stage, several at once, with the usual person and dates |
| Client update | Drafted from finished work only. Blockers and costs are never included |
| Approvals | Each bill shows what to check: no photo, entered twice, higher than usual, over budget. Clear ones can be approved together |
| Payment reminder | WhatsApp opens with the message written |
| Anything else | "Say it or type it": "20 bags cement" opens the filled form, in three languages |

Rules for adding more: say why it is suggested, never save by itself, never show a person a figure their role cannot open, and never call a plan finished work.

Limits: the list of usual jobs per stage is a starting set (`api/config/siteview.php`) and a site engineer should review it. Quick entry knows common words only and stays silent when unsure. The microphone uses the browser's own speech service, which may send the audio to the browser's maker.

## 11. Phone notifications and bill photos

**Notifications.** Each person turns them on for their own phone and picks what they hear about.

| Who | When |
|---|---|
| People who approve | A bill or material request arrives. At 9:00, one summary of what still waits |
| Whoever sent it | It is approved or not approved |
| Person given a task | At once, and at 9:00 on the day it is due |
| Supervisor, engineer | 10:30 if attendance is not marked, 18:30 if the report is not sent. Only on sites that have been working |
| Engineers and managers | A serious issue is reported, also at night |
| Client and their manager | News, questions, answers and messages |

Rules: no amounts, because anyone can read a lock screen. Never outside the person's company and projects, and this is checked again when it is sent. Quiet from 21:00 to 7:00, except serious issues. Signing out stops them.

**Bill photos.** The owner must agree first, and can switch it off at any time. Only the photo goes to the AI service: no supplier list, project or names. What a person typed is never replaced. Doubtful boxes are marked, and Save stays locked until the person confirms they checked. After that the bill needs approval like any other. Each company has a monthly limit.

If the AI declines a bill for a policy reason, the service tries another of its models by itself (`fallbacks` in `BillReader.php`).
