# Feature plan: one app, set up differently for each client

Written 30 December 2026.

## 1. The idea

Most construction software gives every customer every screen. Site View does the opposite. It has many features, but each client
company sees only the ones your team switched on. A small contractor gets a small app. A developer gets a large one.

- Feature list and ready-made sets for each kind of business: `api/config/features.php`.
- You switch features in the Super Admin panel at `/admin`.
- The **server** checks every switch. Hiding a button is not enough, because anyone can call the address behind it.
- Switching off never deletes. The records come back exactly as they were when it is switched on again.
- The full data export always works, also for a company that no longer pays.

## 2. What others offer

Prices and features are from public pages read in December 2026. They change, so check before you quote them to anyone.

| Product | Known for | Public price |
|---|---|---|
| [Onsite](https://onsiteteams.com/onsite-pricing/) | BOQ, RA bills, supplier quotes, approvals, warehouse | ₹12,000 to ₹15,000 per user per year, minimum ₹60,000 to ₹75,000. Enterprise from ₹12 lakh a year |
| [Powerplay](https://www.capterra.com/p/268357/Powerplay/pricing/) | Work, materials, labour, petty cash | ₹71,999 to ₹1,19,999 a year (Capterra) |
| [SiteSetu](https://sitesetu.app/pricing) | Purchase flow, drawings, quality, safety, enquiries | ₹2,500 to ₹5,000 per project per month |
| [RDash](https://rdash.ai/pricing) | Interiors and fit-out | From $1,000 per user per year |
| [Contractor Foreman](https://contractorforeman.com/features/) | Very long feature list | From $49 a month |
| [JobTread](https://www.jobtread.com/features) | Estimates, client selections | $20 per user per month |
| [Buildertrend](https://buildertrend.com/features/) | Client selections, leads, warranty | Not checked |
| [Procore](https://www.procore.com/platform), [Autodesk Forma](https://construction.autodesk.com) | Large projects, drawings, quality | On request |
| [Fieldwire](https://www.fieldwire.com) | Snags and tasks on drawings | Not checked |
| [Kanix](https://www.kanix.com), [NWAY ERP](https://www.nwayerp.com), [Odoo](https://apps.odoo.com), [Quickbase](https://www.quickbase.com) | General or real-estate ERP | On request, or by module |

Not checked in depth: SuperWise (its site was empty, only listings were read), Powerplay's own price page (not found). Nobody tested the
paid products from inside. This is a review of what they publish.

## 3. What each client can have

**Basic, on for every new sign-up:** tasks, daily reports and photos, labour, issues, documents, bills and budget, materials, client app,
Assistant, phone notifications, bill photo reading.

**Switched on when a client needs it:**

| Feature | What it does | Usual for |
|---|---|---|
| Quotations and running bills | Items with rates, paste from Excel, client accepts in the app, bill by finished quantity | Interiors, contractors |
| Subcontractor work orders | Agreed rates, RA bills, money held back, TDS. A bill cannot pass the agreed quantity | Builders, civil |
| Site cash | Who holds how much. Bills lower the balance by themselves | Everyone with site staff |
| Compare supplier rates | Lowest rate first, one tap fills the order | Purchase teams |
| Snag list | Small defects by room, person and date | Interiors, handover |
| Quality and safety checks | Six ready checklists. A failed point becomes an issue | Builders, civil |
| Staff check-in | Time and distance from the site, only at the tap | Larger teams |
| Machines and hire | Hours, diesel, hire bill, reminder before return | Civil |
| Client choices with prices | "Vitrified or marble?" with the extra cost shown | Interiors |
| Enquiries | Who asked for work and when to call back | Everyone who sells |

## 4. Rules about money

- An RA bill is worked out on the value **without GST**: GST is added, then the held back part and TDS are taken off.
- It becomes up to three entries (to pay now, held back, TDS). They are approved and voided together.
- GST, TDS and held back rates are typed by the company. The app never decides them. For contractor payments the usual TDS rates are
  [1%, 2%, or 20% without PAN](https://help.tallysolutions.com/tally/tds-on-contractor-payments-194c/). **Ask your accountant to confirm the sums before the first real bill.**
- An accepted work order counts as money already promised, so the budget warns early.

## 5. What your team can and cannot see

The panel shows counts only: people, projects, entries, last used. It never shows a client's money, projects or documents.
Resetting an owner's password needs a full admin and a reason, and the owner sees it in their own history.

## 6. Not built yet, in this order

1. **GST e-invoice and e-way bill.** Needs a paid GST service provider and an accountant's rules.
2. **Approval in two steps**, for example site manager and then owner above an amount.
3. **Central store** with transfers between sites.
4. **Staff salary.** Has legal rules (PF, ESI), so do it with an expert or connect to a payroll product.
5. **Tally export** in Tally's own format.
6. **Requests after handover** (warranty), as an extra part of the client app.
7. **Pins on drawings** for snags and tasks.
8. **Online payment of your own subscription.** Until then you type the "paid until" date in the panel.

Being the best will not come from the longest list. Ask your first ten clients which switches they really use, and improve those.
