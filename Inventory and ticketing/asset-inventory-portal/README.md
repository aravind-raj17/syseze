# SysEze IT Service Portal: Service Desk (ticketing) guide

This is the complete reference for the SysEze ticketing system: what it does, how to use it day to day, how it is built, how to change it, and everything that has been implemented from the first version to today.

> **The repository is public.** Never put passwords, keys, client secrets or the server `.env` file in this repo, in this README or in any commit. They live only in GitHub **Secrets** and on the server.

---

## Contents

1. [What the system is](#1-what-the-system-is)
2. [Who uses it (roles)](#2-who-uses-it-roles)
3. [Life of a ticket](#3-life-of-a-ticket)
4. [Everyday how-to](#4-everyday-how-to)
5. [Reference: statuses, types, resolutions, priority, numbers](#5-reference)
6. [Emails the system sends](#6-emails-the-system-sends)
7. [Accounts, sign-up, passwords and sign-out](#7-accounts-sign-up-passwords-and-sign-out)
8. [Reports](#8-reports)
9. [How it is built](#9-how-it-is-built)
10. [Deploying and configuration](#10-deploying-and-configuration)
11. [Making changes yourself](#11-making-changes-yourself)
12. [Troubleshooting](#12-troubleshooting)
13. [History: everything implemented, in order](#13-history-everything-implemented-in-order)
- [Asset Inventory and password vault](#asset-inventory-assetssysezecom)
14. [Open to-dos](#14-open-to-dos)

---

## 1. What the system is

One web app, served on two addresses that share the same logins and data:

| Address | What it shows |
|---|---|
| **https://tickets.syseze.com** | **Service Desk**: tickets, triage, approvals, the client portal, sign-up, users and reports |
| **https://assets.syseze.com** | **Asset Inventory**: companies' assets and employees (its own teal login design) |

- Clients (people at the companies you support) sign up, raise requests and follow them.
- Technicians triage, work, get business-sponsor approval and close tickets.
- Admins manage people, companies, settings and reports.
- Email goes out from the **itsupport@** mailbox through **Microsoft 365**.

Links between the two sites: on the Service Desk, **Asset Inventory** (left menu) and the **Assets** / **Employees** buttons on the Companies page open **assets.syseze.com in a new tab**.

---

## 2. Who uses it (roles)

Set in **Users & access**.

| Role | Can do |
|---|---|
| **Administrator** | Everything: users, companies, settings, reports, tickets, inventory, deleting accounts |
| **IT Technician** | Tickets, triage, approvals, inventory, daily tasks, approve/decline new sign-ups, reset client passwords |
| **Helpdesk** | Like a technician but **no inventory** |
| **Client user** | Raise and follow **their own** tickets for their company; rate completed work |
| **Company manager** | Everything a client user can do (including being a business sponsor), plus a read-only view of their own company on the Asset Inventory: assets, employees, documents, reports, and asking to see a password |
| **Pending** | Signed up but not approved yet: sees only a "Waiting for approval" screen |

Extra flag on client users: **Business sponsor**. Sponsors are offered first when a ticket needs approval.

The rules are enforced on the server (Firestore security rules and the PHP API), not just hidden in the screens.

---

## 3. Life of a ticket

```
Client raises request  ─►  TRIAGE  ─►  technician picks the type
                                          │
          ┌───────────────────────────────┼──────────────────────────────┐
     Incident / Problem /           Standard request /                   │
     Pre-approved request           Standard access service request      │
          │                               │                              │
          ▼                               ▼                              │
     IN PROGRESS                 choose business sponsor ─► AWAITING APPROVAL
          │                               │                              │
          │                     Approved ─┘ (back to In progress)        │
          │                     Rejected ─► CLOSED · Rejected (automatic)│
          ▼                                                              │
   Waiting on user  ⇄  In progress                                       │
          │                                                              │
          ▼                                                              │
   Resolve… / Cancel request…  (pick resolution + comment)               │
          ▼
   CLOSED · Completed / Cancelled / Duplicate / …
          │
          └─► (Completed or Workaround) "How did we do?" email 1 day later
```

Key points:

- **Every new client request starts in Triage.** The requester never picks the type; the technician does.
- **Only two types need approval:** *Standard request* and *Standard access service request*. Incident, Problem and Pre-approved never show approvals.
- **There is one way to finish a ticket:** **Resolve…** or **Cancel request…** in the status button. Both open a small window that asks for a **resolution** and a **comment**. There is no separate "Resolved then Closed" step.
- **If the sponsor rejects, the ticket closes itself** as *Closed · Rejected*, with the sponsor's reason.
- **Wrong type?** Use **Back to triage**. Any pending approval is cancelled.
- The requester can **reopen** a closed ticket from their portal ("Not fixed? Reopen").

---

## 4. Everyday how-to

### Technicians

**See what needs doing:** go to **Tickets**. The list opens on **Needs triage** while anything is waiting there. Other views: My open, Unassigned, All open, Awaiting approval, Closed, Everything. You can filter by company, status, priority and assignee, and save a filter.

**Triage a ticket:**
1. Open it. The **Triage this ticket** card is at the top.
2. Click the type:
   - **Incident / Problem / Pre-approved request**: done. The ticket moves to *In progress* and is assigned to you if nobody had it.
   - **Standard request / Standard access service request**: a **Business sponsor** dropdown appears. Select the person and click **Send for approval**. The ticket moves to *Awaiting approval* and the sponsor is emailed.
     - If you don't know the sponsor yet, click **Triage only, send later**. The **Business sponsor approval** box on the ticket lets you send it later.

**Change status:** use the coloured status button at the top right of the ticket (Jira style). It only offers the sensible next steps:
- **In progress**
- **Waiting on user**
- **Back to triage**
- **Resolve…**
- **Cancel request…**
- **Reopen** (closed tickets only)

**Close a ticket:** choose **Resolve…** (defaults to *Completed*) or **Cancel request…** (defaults to *Cancelled*). Then pick the resolution, write a comment for the requester and confirm. The requester is emailed straight away.

**Reply:** use the box under the conversation. **Reply to requester** emails them; **Internal note** is only visible to staff.

**Bulk actions:** tick tickets in the list to reassign them, or move them to In progress or Waiting on user. Closing is never done in bulk.

### Admins

| Task | Where |
|---|---|
| Approve or decline a new sign-up | **Users & access → Waiting for approval**. The company is pre-selected from what they typed; click **Approve** or **Decline**. The menu badge shows how many are waiting. |
| Mark a business sponsor | **Users & access** → client user → **Edit access** → tick **Business sponsor** |
| Delete a test account so the email can register again | **Users & access → Deactivated** → **Delete**. Deactivate the account first. Their tickets stay. |
| Reset someone's password | **Users & access** → **Reset password**, then either **Email a reset link** or **Set a temporary password** |
| Create a staff login | **Users & access → Create user** |
| Add or edit a company, its code and other names people use | **Companies**. The **code** becomes the ticket number prefix. |
| Invite people of one company directly | **Companies → Invite link**. People using this link join that company without approval. |
| Default technician for new tickets | **Settings** (global), or per company in **Companies → Edit** |
| Check email and server status | **Settings → System status** |

### Clients

- Sign up at **https://tickets.syseze.com/register**, then wait for the approval email.
- **Report an issue**: choose a category, give a title and details, and set the urgency. HR can use **New Staff Onboarding** for a structured joiner form.
- **My requests** shows every ticket with its number and status, any approval status, and the closing note.
- After completed work they can give a **1–5 star rating** and a comment.

---

## 5. Reference

### Statuses

| Stored value | Shown to staff | Shown to clients |
|---|---|---|
| `New` | Triage | Received |
| `Processing` | In progress | In progress |
| `Awaiting Approval` | Awaiting approval | Awaiting approval |
| `Pending` | Waiting on user | Waiting on user |
| `Closed` | Closed · *resolution* | Closed · *resolution* |
| `Solved` | Closed (legacy value from the old two-step process) | Closed |

### Ticket types (set at triage)

| Type | Needs sponsor approval |
|---|---|
| Incident | No |
| Problem | No |
| Standard request | **Yes** |
| Standard access service request | **Yes** |
| Pre-approved request | No |

A ticket counts as triaged only once a technician has chosen a type, which is recorded in `triagedAt`. Old tickets with an automatic type still show as *Needs triage*.

### Resolutions (when closing)

| Resolution | Rating email 1 day later? |
|---|---|
| Completed | Yes |
| Workaround provided | Yes |
| Cancelled | No |
| Rejected (set automatically when the sponsor rejects) | No |
| Declined | No |
| Duplicate | No |
| Cannot reproduce | No |
| No response from user | No |

### Priority

Priority is calculated from **Urgency × Impact**:

| Impact \ Urgency | Low | Medium | High |
|---|---|---|---|
| **Low** | Low | Low | Medium |
| **Medium** | Low | Medium | High |
| **High** | Medium | High | Very High |

### Categories

Hardware, Software, Network, Account & Access, Email, Printer, New Staff Onboarding, Other.

### Ticket numbers

- Each company has its own running number: **`CODE-001`, `CODE-002`, …**. `CODE` is the company's **code** from the Companies page, keeping only letters and numbers.
- Numbers are given by the server as soon as a ticket is created, before any email goes out, using an atomic counter (`counters/{companyId}.ticketSeq`). Two tickets can never get the same number.
- If a ticket ever misses its number, the hourly job numbers it.
- Changing a company's code only affects **new** tickets.
- If the number hasn't arrived yet, `TKT-xxxxxx` is shown briefly.

---

## 6. Emails the system sends

All emails come from the **itsupport@** mailbox via Microsoft 365, with SysEze branding.

| When | To | Subject (example) |
|---|---|---|
| Client raises a ticket | Requester | `[CODE-001] We have received your request` |
| Client raises a ticket | Assigned technician | `[CODE-001] New ticket: …` |
| Ticket assigned or reassigned | Technician, and the requester (once per technician) | `… is now handling your request` |
| Reply to requester | The other side | New reply on the ticket |
| Sent for approval | Business sponsor | `Approval needed: … [CODE-001]`, with **Approve** and **Reject** buttons (no login) |
| Sent for approval | Requester | `[CODE-001] Waiting for approval` |
| Sponsor approves | Technician and requester | `Approved — work is going ahead` |
| Sponsor rejects | Technician and requester | `Rejected: …`. The ticket is closed as Rejected. |
| Technician closes | Requester | `[CODE-001] Completed: …` or `Closed (Duplicate): …`, with the technician's comment |
| Email arrives at itsupport@ | Sender, and technician | `[CODE-001] We have received your request: …` / `New ticket by email: …` |
| Email reply from the requester's side | Technician | `[CODE-001] … replied: …` (or `Reopened — …`) |
| 1 day after Completed / Workaround | Requester | `[CODE-001] How did we do?` (★ rating) |
| Ticket reopened | Technician | `Reopened: …` |
| Ticket rated | Technician | `Rated 4/5 by …` |
| Someone registers | Admin (`ADMIN_REPORT_EMAIL`) | `Account waiting for approval: …` |
| Account approved | New user | `Your SysEze Service Desk account is approved` |
| Forgot password | User | `Reset your SysEze password`, linking to the SysEze reset page |
| 1st of each month | Each company's contact, and admin | Monthly report (see [Reports](#8-reports)) |

The sponsor's approval email and page show the request **exactly as the user wrote it**. The technician types nothing extra.

### Tickets from email

People can raise and follow up tickets just by emailing **itsupport@**. An admin turns this on in **Settings → Tickets from email** and enters the mailbox address. A **Hostinger cron job** reads the mailbox every 5 minutes (see below). **Check mailbox now** runs a check straight away.

**Cron job (Hostinger hPanel → Advanced → Cron Jobs → Custom, every 5 minutes):**

```
curl -s -X POST -H 'Content-Type: application/json' -d '{}' 'https://tickets.syseze.com/api/index.php?action=mail_poll' > /dev/null
```

If it stops running, Settings → Tickets from email shows an old “Last checked” time.

- **New email → new ticket in Triage.** It is accepted if the sender has a portal login for a company, or their email domain is listed under **Email domains** on a company (Companies → Edit). The ticket's source is **Email**. The usual technician is assigned, and both the technician and the sender get the normal emails.
- **Reply → added to the ticket.** The reference in the subject, e.g. `[ARP-012]`, picks the ticket. The reply is accepted from:
  - the requester or a watcher
  - anyone at that company
  - a technician. Their email reply goes to the requester as a public reply.

  Quoted earlier messages are cut off.
- **Replies change the status.** A reply moves a *Waiting on user* ticket back to *In progress*. A reply to a ticket closed in the last 30 days reopens it. After 30 days, it starts a new ticket that mentions the old one.
- **People without a portal login** get every normal email (received, assigned, replies, approval, closed) without portal buttons. Each email asks them to reply to it instead. They don't get the next-day rating email, because rating needs the portal.
- **All ticket emails reply to itsupport@** while this is on, so answers come back into the ticket.
- **Never turned into tickets:**
  - auto-replies and out-of-office messages
  - bounces, no-reply senders and bulk mail
  - emails from technicians that aren't replies
  - unknown senders
  - personal mail domains (Gmail, Outlook.com and similar). These can't be company domains.
- **Every processed email** is marked as read and gets an Outlook category, e.g. `Portal: ticket ARP-012` or `Portal: unknown sender, no ticket`. Only email received after the feature was switched on is processed.
- **Attachments** stay in the mailbox. The ticket notes that there were some.
- **Needs** the Microsoft 365 app to have the **Mail.ReadWrite** application permission (admin consent) for the itsupport@ mailbox, in addition to Mail.Send.

---

## 7. Accounts, sign-up, passwords and sign-out

- **Sign-up** at `/register` asks for name, email, company (free text), optional phone, and a password.
  - Every sign-up is **pending** until an admin or technician approves it.
  - The server guesses the company in the background from the typed name, spelling variants, legal suffixes, "other names" and the email domain. This only pre-selects the company on the approval screen; nothing is shown to the person signing up.
- **Company invite links** (Companies → Invite link) let people join that company directly.
- **Passwords:**
  - At least 10 characters, with letters and numbers.
  - "Forgot password" sends a branded email from itsupport@, and the link opens **/reset-password** on the same site.
  - A technician can set a temporary password, which the person must change at their next sign-in.
- **Automatic sign-out:** everyone is signed out after **10 minutes** of inactivity.
- **Deactivate** blocks sign-in immediately. **Delete** (admins only, deactivated accounts only) removes the login completely so the email can be reused.
- **Separation of duties:** the person who raised a ticket, and the technician asking, can never be the approver. This is enforced in the screen, the API and the database rules.

---

## 8. Reports

**Reports page (admins):**
- The monthly ticket summary per company.
- Open and closed counts.
- **Tickets by type, per technician**, for this month, last month, the last 90 days or all time.
- Assets and employees by status.
- Daily task entries.
- Downloads (Excel/CSV/PDF). The ticket download includes number, type, status, resolution, priority, requester, assignee and who triaged it.

**Monthly email report:** `monthly-report-automation/monthly-report.php` runs from a Hostinger cron job on the 1st of each month. It sends each company a branded Excel workbook covering assets, employees and tickets with their numbers, plus a per-company ticket summary to the admin.

Exported spreadsheets are protected against formula injection.

---

## 9. How it is built

| Part | Technology |
|---|---|
| Web app | React 19, Vite, Tailwind CSS v4, React Router 7 |
| Login and database | Firebase Authentication and Cloud Firestore (with security rules) |
| Server API | PHP on Hostinger (`public/api/index.php`), using a Firebase service account |
| Email | Microsoft Graph `sendMail` (Entra ID app registration, Mail.Send), with SMTP as a fallback |
| Hosting | Hostinger, deployed automatically from GitHub Actions over FTPS |
| Scheduled work | GitHub Actions hourly ping (`portal-scheduled-jobs.yml`) and Hostinger cron (monthly report) |

### Folders and important files

```
Inventory and ticketing/
├── asset-inventory-portal/          ← the web app (this folder)
│   ├── src/
│   │   ├── App.jsx                  routes; T() = Service Desk only, I() = inventory only
│   │   ├── ticketConstants.js       statuses, types, resolutions, priority, ticket numbers
│   │   ├── roleConstants.js         roles and permissions
│   │   ├── lib/sites.js             tickets vs assets site split, cross-site links
│   │   ├── lib/tickets.js           create / triage / close / back-to-triage / comments
│   │   ├── lib/approvals.js         create / cancel / decide approvals
│   │   ├── lib/users.js             approve / decline / delete accounts, password resets
│   │   ├── lib/api.js               calls to the PHP API
│   │   ├── pages/                   TicketList, TicketDetail, Approvals, UserManagement,
│   │   │                            Reports, Settings, ApprovePage, portal/* (client screens)
│   │   ├── components/tickets/      TriagePanel, StatusMenu, CloseTicketDialog,
│   │   │                            ApprovalPanel, Conversation, RatingCard, …
│   │   └── auth/                    Login, Register, ForgotPassword, ResetPassword,
│   │                                PendingAccount, IdleLogoutWatcher, AuthContext
│   ├── public/api/                  PHP API (served at /api/index.php)
│   │   ├── index.php                every server action (see below)
│   │   └── lib/                     Firebase.php, Mail.php, Config.php, RateLimit.php,
│   │                                CompanyMatch.php
│   ├── firestore.rules              database security rules
│   └── scripts/deploy-firestore-rules.php   publishes the rules
├── monthly-report-automation/       monthly Excel report (PHP, run by cron)
└── ../.github/workflows/            deploys and scheduled jobs
```

### Database (Firestore collections)

| Collection | Holds |
|---|---|
| `users` | name, email, role, clientId, active, isSponsor, requestedCompany, suggestedClientId, approval/decline info |
| `clients` | companies: name, **code**, aliases, **emailDomains**, contact, default technician, approver |
| `tickets` | the ticket: `ref`, `refNumber`, type, triage info, status, resolution, resolutionNote, priority, assignee, requester, approval fields, rating, email-tracking timestamps |
| `ticketComments` | replies, internal notes, and the system history (cannot be edited or deleted) |
| `approvals` | one per approval request; the 48-character id is the sponsor's one-time link |
| `counters` | per-company ticket number counter |
| `settings` | default technician, `emailToTicket` and `supportMailbox` (Tickets from email) |
| `serverState` | server only (no browser access): mailbox position and the last check's result |
| `registrationLinks` | company invite links |
| `auditLog` | role changes, approvals, deletions, password resets (append-only) |
| `assets`, `employees`, `activityLog`, `dailyTasks` | inventory and daily tasks |

### Server API actions (`/api/index.php?action=…`)

| Action | Who can call it | What it does |
|---|---|---|
| `health` | anyone | Status check used by Settings → System status |
| `register` | anyone | Creates a **pending** account and emails the admin |
| `password_reset` | anyone | Sends the branded reset email. The reply is always the same. |
| `scheduled_jobs` | anyone (no input) | Numbers missed tickets and sends the 1-day feedback emails |
| `mail_poll` | anyone (no input) | Reads new email in the support mailbox into tickets and replies (only when switched on) |
| `inbox_status` | admin | Last mailbox check, result and any error (Settings) |
| `notify` / `approval_decided` | sponsor's page | Records the decision, updates or closes the ticket, emails people |
| `notify` (ticket events) | staff or the ticket's requester | Ticket numbering and all ticket emails |
| `send_approval` | staff | Emails the sponsor |
| `approve_account`, `decline_account` | staff | Decides on pending sign-ups |
| `set_password`, `set_disabled` | admin (password: technicians for client users) | Temporary password, block or unblock a login |
| `delete_account` | admin | Permanently deletes a deactivated account |

---

## 10. Deploying and configuration

**Everything deploys automatically when changes are pushed to `main` on GitHub:**

| Workflow | Does |
|---|---|
| `deploy-portal.yml` | Builds the app and uploads it to both `/assets/` and `/tickets/` on Hostinger |
| `deploy-server-config.yml` | Writes the server `.env` and service-account file from GitHub Secrets, and publishes `firestore.rules` |
| `deploy-monthly-report.yml` | Uploads the monthly report script |
| `portal-scheduled-jobs.yml` | Every hour, calls `scheduled_jobs`. You can also run it by hand from the Actions tab. |

**GitHub Secrets and variables** (names only; the values are never in the repo):

- `FTP_HOST`, `FTP_USER`, `FTP_PASS`: Hostinger upload access
- `PORTAL_ENV`: the full server `.env` text
- `FIREBASE_SERVICE_ACCOUNT`: the Firebase service-account JSON
- Variable `SITE_SPLIT=true`: switches on the tickets/assets split

**Server `.env` settings** (inside `PORTAL_ENV`):

| Setting | What it is |
|---|---|
| `GRAPH_TENANT_ID`, `GRAPH_CLIENT_ID`, `GRAPH_CLIENT_SECRET` | Microsoft 365 app registration used to send email |
| `MAIL_FROM` | The mailbox emails are sent from (itsupport@) |
| `ADMIN_REPORT_EMAIL` | Admin address for sign-up alerts and the monthly summary |
| `PORTAL_URL` | Base address used in email links (`https://tickets.syseze.com`) |
| `ALLOWED_ORIGINS` | Extra sites allowed to call the API (optional) |
| `SERVICE_ACCOUNT_PATH` | Where the service-account file is on the server |
| `SMTP_*` | SMTP fallback (optional) |

The `.env` and service-account files live in `public_html/monthly-report-automation/`, which blocks all web access.

**To change a secret** (for example after rotating a key): GitHub → repository → Settings → Secrets and variables → Actions → update the value. Then run **Deploy Server Config & Firestore Rules** from the Actions tab.

---

## 11. Making changes yourself

```bash
cd "Inventory and ticketing/asset-inventory-portal"
npm install            # first time only
npm run dev            # local preview at http://localhost:5173
npm run build          # must succeed before pushing
npx oxlint src         # code checks
php -l public/api/index.php   # check every PHP file you changed
```

Then commit and push to `main`. The site updates in about a minute; check the **Actions** tab on GitHub.

Common edits:

| I want to… | Change |
|---|---|
| Rename, add or remove a **ticket type**, or decide which types need approval | `TICKET_TYPE_INFO` in `src/ticketConstants.js` (`needsApproval: true`) |
| Change the **resolutions**, or which ones get a rating email | `RESOLUTIONS` in `src/ticketConstants.js` **and** the `RESOLUTIONS` list at the top of `public/api/index.php`. Keep both the same. |
| Change **categories** | `TICKET_CATEGORIES` / `CATEGORY_META` in `src/ticketConstants.js` |
| Change **status names** | `STATUS_LABELS` in `src/ticketConstants.js`. Don't change the stored values. |
| Change the **sign-out time** | `STAFF_IDLE_MS` / `CLIENT_IDLE_MS` in `src/auth/IdleLogoutWatcher.jsx` |
| Change **email wording** | the matching section in `public/api/index.php` (search for the subject text) |
| Change **who can do what** in the database | `firestore.rules`. It publishes automatically when pushed. |
| Change the **ticket number format** | `$assignRef` in `public/api/index.php` (`sprintf('%s-%03d', …)`) |

After changing CSS or the app, ask users to refresh with **Cmd+Shift+R** (Mac) or **Ctrl+F5** (Windows).

---

## 12. Troubleshooting

| Problem | Check |
|---|---|
| "I don't see the latest change" | Hard-refresh the page. Check the deploy succeeded in GitHub → Actions. |
| Emails not arriving | Settings → System status: "Outgoing email configured" should be ✔. Check the Microsoft 365 app registration secret hasn't expired, and that the mailbox access policy allows itsupport@. |
| Sponsor didn't get the approval email | On the ticket, use **Resend**, or **Copy link** and send it yourself. The link works without login. |
| A new user can't sign in after registering | They are pending: approve them in Users & access → Waiting for approval. |
| "An account with this email already exists" when testing | Deactivate, then **Delete** the old account in Users & access. |
| Ticket shows `TKT-…` instead of a company number | It gets one within the hour, or run **Portal Scheduled Jobs** from GitHub → Actions. |
| Feedback emails not going out | GitHub → Actions → **Portal Scheduled Jobs** should run hourly. GitHub pauses scheduled workflows after 60 days without repository activity; re-enable it there. |
| Emails to itsupport@ don't become tickets | Settings → Tickets from email shows the last check and any error. HTTP 403 means the app lacks **Mail.ReadWrite** or the access policy excludes the mailbox. In Outlook, the email's category says why it was skipped (e.g. unknown sender: add the domain to the company). |
| Database "permission denied" errors after a rules change | GitHub → Actions → **Deploy Server Config & Firestore Rules** log. |
| Server status check | Open `https://tickets.syseze.com/api/index.php?action=health` |

---

## 13. History: everything implemented, in order

### July 2026: first version

- **Scaffold.** React + Vite + Firebase app with assets, branding, theming, and bulk import/export.
- **IT service desk module** (GLPI-inspired, original implementation):
  - tickets with urgency × impact priority
  - categories, sources and observers/watchers
  - comments and a dashboard with stat tiles and charts
- **Employees** tab, linked to the asset "Assigned to" field; employee bulk upload/export; **Reports** section.
- **Deployment to Hostinger** (assets.syseze.com) via GitHub Actions; cache headers fixed so deploys show immediately.
- **Role-based access** (admin/standard), **Daily Tasks** (client visit log), admin reports.
- **Monthly report automation:** a PHP cron script that emails each company a branded Excel workbook.
- **Security fixes:**
  - CSV/Excel formula-injection guard
  - safe admin bootstrap
  - auto sign-out
  - user deactivation and password reset
  - daily-task delete/export
- **Jira-inspired ticket upgrades:**
  - edit and delete comments
  - History tab
  - due dates and Overdue flags
  - watchers
  - bulk actions
  - saved filters
  - redesigned sidebar

### December 2026: Service Desk v2 and go-live work

- **Ticketing portal v2:**
  - Firestore rules rewritten with proper roles; nobody can make themselves admin
  - client self-service portal with company invite links
  - auto-assignment to a default technician (global or per company)
  - approvals with one-click approve/reject
  - 5-star feedback
  - PHP API for email, password resets and disabling logins
  - security headers
  - monthly per-company ticket summary
- **Two sites:** the Service Desk moved to **tickets.syseze.com**, and inventory stays on **assets.syseze.com**, with the same app, data and logins.
- **A separate login design for the assets site** (teal "inventory" look).
- **Email via Microsoft 365** (Graph API) from the itsupport@ mailbox.
- **Firestore rules published automatically** through the Rules REST API.
- **Open self-registration** with background company matching (no company names shown on the page). Requesters are kept informed about assignment and approvals.
- **Business-sponsor approvals:**
  - the requester or the technician can never approve
  - people can be flagged as sponsors
  - self-explanatory approval emails
  - a no-login approve/reject page
- **New Staff Onboarding** request form; **10-minute** automatic sign-out.
- **Branded password reset:** emails come from itsupport@ and open SysEze's own reset page.
- **A single Close step:** pick a resolution and write a comment; the requester is emailed immediately and gets the rating email 1 day later.
- **Triage:** technicians classify each ticket. Added the Needs triage view, the type-by-technician report, and type and resolution in exports. The "Where are you?" field was removed from the client form.
- **Sign-ups wait for approval**, and admins and technicians approve in one click with the company pre-selected.
- **Admins can delete deactivated accounts**, so test emails can be reused.
- **A Jira-style status button**; the list no longer offers Resolved/Closed shortcuts and opens on Needs triage.
- **Per-company ticket numbers** (`CODE-001`), used everywhere including emails and the monthly report.
- **Approvals only for Standard and Standard access service requests.** The old test tickets were deleted for a fresh start; a backup was kept off GitHub.
- **Approval without a form:** pick the sponsor during triage and send in one click. The sponsor sees the user's request as written; there are no cost or reason fields.
- **The sponsor is a simple dropdown.** **Back to triage** fixes a wrong type and cancels any pending approval.
- **Sponsor rejection closes the ticket** as *Closed · Rejected*.
- **The Asset Inventory opens in a new tab** from the Service Desk.
- **Security reviews** of the changes: no high or medium issues found.

---

## Asset Inventory (assets.syseze.com)

**Who can use it:**
- Administrators
- IT Technicians
- **Company managers**

Everyone else who signs in, such as client users and Helpdesk, sees a "No access" page with a link to the Service Desk. Company managers see the reverse on the Service Desk. The database rules enforce the same limits.

**Look:** the whole site uses the teal colours of its sign-in page. The palette is in `html.site-assets` in `src/index.css`.

**Dashboard:**
- device totals
- the share of devices assigned to people
- spare stock and devices in repair
- warranty alerts (expired, or ending within 90 days)
- devices by status and by type
- a card per company with a status bar
- a warranty watch list
- recent changes

**Company manager** (role *Company manager* in Users & access, tied to one company):
- Sees only their own company: an overview, assets, employees and the password list.
- Can download the asset report (Excel or PDF) and the employee list.
- Cannot change anything on the Asset Inventory. They also use the Service Desk like a client user (see below).
- To create one: **Users & access → Create user → Company manager → choose the company**.

### Password vault

**Where:** Menu → **Password vault**, or a company's **Passwords** tab.

**How passwords are stored:**
- Passwords and notes are encrypted on the server (AES-256-GCM) with the `VAULT_KEY` secret.
- The database only ever holds scrambled text, and browsers cannot read it at all.
- Names, usernames and web addresses are visible to admins and technicians, and to that company's managers.

| Who | Can see a password |
|---|---|
| Administrator | Any time, no approval |
| IT Technician | Asks for a company and gives a reason. When an admin or **another** technician approves, they can see that company's passwords for **24 hours**. |
| Company manager | Asks for **one** password and gives a reason. When approved, they can view it **once**. It hides after **10 minutes**, and the approval must be used within 24 hours. |
| Anyone else | Never |

More rules:
- Nobody can approve their own request. Approvers get an email; the person asking gets an email with the decision.
- Technicians can add and edit passwords without approval. Only admins can delete them.
- On screen, a password shown to staff hides itself after 2 minutes. Click Show again to see it.
- **Every** view, add, change, delete and decision is written to the vault **Activity log**, which only admins can see.

**Approve requests:** Menu → **Access requests**. The badge shows how many are waiting.

**The vault key (`VAULT_KEY`):**
- It is a GitHub secret. **Deploy Server Config & Firestore Rules** adds it to the server `.env`.
- Keep a copy somewhere safe, for example your own password manager. **If it is lost, the stored passwords cannot be recovered.**
- Never change it once passwords are stored. They would all become unreadable.

### Company managers on the Service Desk

A company manager is also a client user:
- They can raise tickets and follow their own requests on tickets.syseze.com.
- They can be ticked as **Business sponsor** and approve requests.
- On the Service Desk, the top menu has **Our assets**, which opens the Asset Inventory.
- On the Asset Inventory, the menu has **Report an issue** and **My requests**, which open the Service Desk.

### Documents on assets

Each asset has a **Documents** column, for example for a signed onboarding form, a hand-over sheet or photos.

- **Technicians and admins** upload files there by dropping them in or choosing them. Allowed types are PDF, photos (JPG, PNG, HEIC, WebP), Word, Excel, CSV and text, up to 20 MB each, with an optional description.
- **Everyone who can see the asset**, including that company's managers, can **View** a preview (PDFs, photos and text) or **Download** the file.
- **Only an admin, or the person who uploaded the file,** can delete it.

How files are stored:
- Files are kept on the Hostinger server in the private config folder, under `asset-files/`. The web cannot reach that folder.
- Files are only ever handed out through the API, after checking who is asking.
- The list of files is in the Firestore `assetDocuments` collection.
- Each upload is added to the asset activity log.

### Sign-in logs (admins only)

To open them: **Administration → Sign-in logs** (on either site).

- Every sign-in to either site is recorded: successful and failed.
- Each entry shows the person, the time, the site, the **IP address** (click it to look up where it is) and the browser and device.
- **new IP** marks a person signing in from an address they haven't used before.
- Only admins can read the logs. The server writes them; nobody can edit them.
- The hourly job **deletes entries older than 30 days**.

**Key files:**
- `public/api/lib/Vault.php`: encryption
- `vault_*` actions in `public/api/index.php`
- `src/lib/vault.js`
- `src/pages/ClientPasswords.jsx`
- `src/pages/Vault.jsx`
- `src/components/InventoryDashboard.jsx`

---

## 14. Open to-dos

- [ ] **Rotate keys before go-live:** create a new Firebase service-account key and a new Entra ID client secret, update the `FIREBASE_SERVICE_ACCOUNT` and `PORTAL_ENV` secrets, run **Deploy Server Config & Firestore Rules**, then delete the old key and secret.
- [ ] **Restrict the Microsoft 365 app to the itsupport@ mailbox** with `New-ApplicationAccessPolicy` (Exchange Online PowerShell).
- [ ] Create the technician accounts and set the **default technician** in Settings.
- [ ] Tick **Business sponsor** on the right person at each company.
- [ ] Decide whether each company's **code** (the ticket prefix) is final.
- [ ] Set the **`VAULT_KEY`** GitHub secret (see Asset Inventory → Password vault), keep a copy safe, then run **Deploy Server Config & Firestore Rules**.
- [ ] **Tickets from email:**
  - Give the Entra ID app the **Mail.ReadWrite** application permission and grant admin consent.
  - Include itsupport@ in the access policy.
  - Add each company's **Email domains**.
  - Add the Hostinger **cron job** for `mail_poll`, every 5 minutes.
  - Turn it on in **Settings → Tickets from email**.
- [ ] Confirm the Hostinger **cron job** for `monthly-report.php` runs on the 1st of each month.
