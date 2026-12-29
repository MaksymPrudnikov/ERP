# Users and the server

People and their sign-ins, access to sections, the sign-in log and connecting a computer to the server (Cloud). The
section is visible to people with the Users box ticked in Users — the administrators.

## The screen

Pills **Office** (people with an office sign-in), **Production** (people with a station sign-in), **Sign-in log**,
**Cloud** — with record counts. Above the table, for the ticked person, **Edit** and **Remove**; on the right **Add
user**. Tables work as in Sales ([lists.en.md](lists.en.md)).

- **Office**: Name, Now (where the person is signed in now, otherwise when they were last seen), Sections, Password (set /
  not set). A server administrator also sees the **Server** column — the sign-in email and “same” / “differs” / “not on
  server”.
- **Production**: No., Name, Now, PIN.

## A person

A person has two sign-ins, both optional, possibly both — for example a shop foreman (owner, 3 Oct 2026).

- **Name** — required.
- **Office sign-in · password · sections**:
  - **Password** — 8 characters or more. The first password is given only in Users: nobody can make one up on the
    sign-in screen, or anyone at the computer could take someone else's name. After that people change their own
    password: their name at the bottom of the menu → **Change password** (or **Sign out**).
  - **Server login** — the email for the server sign-in, one per person. You can change your own only to one the server already has: a typo
    would lock out the only administrator. Give a new email to a new user first (29 Dec 2026).
  - **Sections** — boxes for menu sections, **All** / **None**. Access is “sees / does not see” (owner's choice): a
    section without its box is not in the menu and cannot be opened. Two boxes have no menu item: **Screens** — place
    reports on station and people screens (Reports → Show on); **Cost & margin** — see and edit purchase prices in Data
    and the margin of orders. With the server it closes them on the server too: without it (and without Purchasing) the
    computer gets no purchase prices, and the monthly archive runs on a computer that has the box.
- **Station sign-in · number · PIN**: **No.** — the personal number, **PIN** — 4 digits. “Any station. The office gives
  the PIN.” People do not change their PIN themselves. Removing a PIN ends the station sign-in at once.
- **Save** / **Cancel**. Passwords and PINs are not stored — only their fingerprints. Switching to another Users tab with
  an unsaved card asks “Discard unsaved changes?”.

**Users never locks itself**: the last person with the Users box cannot lose it or be removed — “Someone must keep
Users”. An administrator (the Users box) sees everything.

## Sign-in log

Sign-ins and sign-outs: When (14 days by default), Who, What, Where (office, Station CUT…), Note. The log is this
computer's (“this computer only”).

## The server (Cloud)

Each computer works with its own database in the browser; the server is the shared copy through which computers
exchange their edits. Without a network the queue of edits waits and survives F5.

ERP opens at its own address `https://marketing-farm.agency` (the old github.io link leads there too) and talks over
the network only to its Supabase server and Google Maps (trip kilometres): nothing from the database goes to another
address (9 Nov 2026).

### Connecting a computer

- While a computer is not connected, the bottom bar shows **Connect server**: a small window with Server, Publishable
  key, Email, Password, **Connect**. The same is in Users → Cloud.
- The first connection goes straight to Download: the browser database is replaced by the server's (it asks “Replace
  this browser database?”). Any server member may download, not only Users.
- **One sign-in**: once connected, ERP signs in with the server password — no separate ERP password. Sign out in Cloud
  signs out of ERP too. Stations sign in as before, with number and PIN.
- **A station computer** is connected once by someone from the office: Connect server, email and password of a server
  login. That login's rights are the whole computer's rights: Production is enough for a station (with it the station
  cannot rewrite payments or the archive). People then sign in with number and PIN and never see the server login.
  Sign out also closes the sign-in on the server (24 Nov 2026).
- **Server sign-in expired** — the bottom bar says “Sign in to the server again.”: changes wait in the queue and are not
  lost. Users → Cloud (or Connect server at the bottom) → the same email and password → Connect; the queue goes by itself.

### Users → Cloud

- **Server**, **Publishable key**, **Email**, **Password**, **Connect**; status: Not connected, Signed in · email,
  Connected · name (· admin). **Check** — test the connection, **Sign out**.
- **Sync**: **Upload this database** — this database becomes the server's (the server must be empty; needs a server
  administrator; with "Not saved" at the bottom Upload refuses "Not saved here. Retry save, then Upload." — press
  Retry save first); **Download from server** — this computer's database is replaced by the server's; **Stop sync** — the
  computer stops syncing and keeps its database as it is. Status: Synced, N waiting, Offline · N waiting,
  Server is full · N waiting (explained below).
- **Access** (server administrators) — which sections are needed to read and write each table on the server: Table,
  Read, Write, Edit, ×, **Add rule**, **Save access**, Refresh. “No rule — everyone.” Without the section a person gets
  no rows of that table, even around the screen.
- **Journal** (server administrators) — who wrote what to the server: **Show journal** lists the last 200 records, newest
  first: When, Who (name or sign-in email), Computer, Result (**Saved**, **Denied** — no access to the table's section,
  **Conflict** — changed on another computer), What (tables and row counts, e.g. `orderEvent × 3, salesOrder`). **Older**
  — the next 200, **Refresh** — again. The server keeps the journal itself; a computer cannot erase it.
- **Data** — **Export JSON**; while not syncing also **Import JSON**, Restore pre-import backup and **Clear database**.
  With a server they are hidden: replacing the database would hit everyone. Import and Export are for testing; working
  data lives on the server (owner, 19 Oct 2026).
- **Before the shop goes live** (owner, 15 Dec 2026): Data — glass, prices, works, customers, settings — moves over
  as is. Test orders and everything grown from them (batches, shipments, payments, stock) do not: orders start from
  zero. Old test lines carry old rules — for example, a Muntin line saved before 14 Dec 2026 does not know its count method.

### Rights on the server

Saving a person in Users sends their section boxes to the server: the Users box makes a server administrator, no office
sign-in disables the server sign-in, a changed email disables the old sign-in. A new password for a person with an email
is a new server sign-in.

**A login with this email already existed** (29 Dec 2026). When a person gets rights for the first time and this Save did not create the login,
the ERP asks: “A server login for … already exists. It keeps its own password.” or “Give server access to …?”

- **OK** — you or this person created the login. They get the rights, the login keeps its own password.
- **Cancel** — nobody knows about this login: an outsider may have created it. No rights on the server (“no server access given”). Delete the
  login: Supabase → **Authentication** → Users, then Save the person again.

“Server access not changed, save again” — the list of people did not come from the server (no connection): the rights stay as they were, Save again.

“The password you typed was not set” in Users → Cloud — the login existed already and the typed password was not applied. The person changes it:
their name at the bottom of the menu → **Change password**.

**Before real data** turn off open registration in Supabase: Authentication → **Sign In / Providers** → **Allow new users to sign up**. After that a
new login is made there too: Authentication → Users → **Add user**, then Save the person in the ERP and OK the question.

**Who gets prices from the server** (25 Dec 2026). Others do not get them at all — they are not in the browser either, not just off the screen:

| What | Who sees it |
|---|---|
| Order prices and totals, payments, statements | Sales, Finance, Commissions |
| Sale prices in Data, customer price lists | also Data and Customers |
| Purchase prices | Cost & margin or Purchasing |
| Cost and margin | Cost & margin |

- A station or shipping computer needs only Production and Shipping: sizes, weight, drawings, Work order and stickers are the same as
  everywhere. About money it knows one thing: the order is paid or not. The balance warning shows no amount.
- Tick or untick a box and prices arrive on or leave the computer by themselves, usually at once, 5 minutes at most. While they are on the
  way, a new order, Save, Save as Draft, Update prices, Convert, customer price lists and the Data tab say “Prices are still loading”: close the
  order and open it again in a minute. Prices on other computers do not change meanwhile.
- Export and Upload are refused on a computer without prices (“Prices are hidden on this computer”) — the copy would be incomplete.

### What the bottom bar says

- **Editing here** — this tab writes to the database. **Editing in another tab** — another tab writes; this one is for
  viewing. **Not saved**, **Older version** (a new program version is out) — tell the administrator.
- **Damaged on the server: 76031. Save it again on a computer that has it.** — this order's row on the server cannot be read; everything
  else has arrived. Open the order on a computer that has it and press Update — the row is written whole again.
- **Server has a new database · Download** — the server has a new database (it was cleared and filled again). Syncing
  stops until this computer presses **Download from server** in Users → Cloud (the button is right there, no Stop sync
  needed); otherwise the old database would mix with the new one
  (9 Nov 2026). The same for a computer with no changes of its own: it adds nothing from the new database, after F5
  too (19 Nov 2026).
- “Changed on another computer: … Server copy shown.” — someone was first: this computer's rows went back to the server
  copy; every such order is named, six at a time and “+N more”. Station scans, Undo, Recut, “Yes, done” and loading are not lost this way:
  they repeat by themselves (Production, “Server link”). “Not accepted by the server (…)” — the record
  holds something the server will never take (it refused three times): it leaves the queue so it does not hold the rest. After “Changed on another computer”: this computer's change to
  the named orders was not recorded — open the order (it already shows the server copy) and make the change again; who
  wrote what first — Users → Cloud → Journal, Conflict rows (24 Nov 2026). “No access on server: …” — the person lacks the section for those records.
- **Server is full · N waiting** (and a red bar on top) — the server has no space left: everything new is saved on this
  computer and goes out by itself when there is space. Do not enter anything again, tell the administrator; do not clear this
  browser's data. **Server is busy · N waiting** — the server does not respond, it goes out by itself. **N waiting · will retry**
  — the server could not handle that record, ERP repeats it in a few minutes, the rest has gone (22 Dec 2026).
- **New version · Reload** (and the bar “A new version is out. Reload to sync.”) — a new version of ERP is out and this tab
  was opened before it. Press **Reload**: what you entered is already saved and goes out by itself. Until then nothing is sent
  from here — an old tab would erase the new fields (22 Dec 2026).
- “…: deleted on another computer, kept here — has orders.” — the customer was deleted on another computer but has an order
  here: the card is back for everyone (22 Dec 2026).
- **1 waiting for Ann** — someone else worked on this computer and their changes did not go out in time, and the person signed
  in now has no access to them (a payment, for example). They go out when that person signs in here again. Normally it does not
  get this far: before another person signs in, ERP sends the previous person's changes (22 Dec 2026).
- “Went to the archive on another computer: …” — an order edited here was already sent to the archive by another computer.
- The server gives the number of a new document (order, quote, PS, payment, PO, customer code `C-`). While the document
  waits to be sent (no connection), its paper and PDF print with a small red **DRAFT** next to the number. If another
  computer took the number first, the server gives the next one, and “Number changed: 76003 → 76004” stays at the
  bottom until closed (24 Nov 2026). When a person gets more rights (Finance added), the old rows of that section arrive
  by themselves, no Download needed; when rights shrink, rows of sections the person no longer sees leave this computer
  (and Export), they stay on the server.
- “Something went wrong: …” — an action failed with a program error and may not have finished: check the result. Tell the administrator
  the error text; **Hide** hides it.
- A decision on a shared balance made on two computers the same minute is recorded once; the second gets “Changed on
  another computer”: a refund or allocation from one payment, payments on one debt, an agent payout, a payment or a PS on an order that was cancelled or deleted, a PS with the same
  units, a count of sheets, consumables or Stock items, an `S-` piece in a cut layout or Not found, a batch with the same
  glass, a QuickBooks export. Facts never conflict: supplier payments and invoices, receiving, Add / Remove, write-offs,
  scans (9 Nov 2026).
- On the right — the database size (DB … MB).

### Update the SQL on the server

Users → Cloud → Sync tells the administrator “Server SQL is not up to date. Run schema.sql in Supabase.” — the server file is newer than
the one in Supabase. The ERP works with the old one too, but the new server rules are not in force yet (22 Dec 2026).

1. On GitHub open `tools/supabase/schema.sql` in main, button **Copy raw file**.
2. Supabase → the ERP project → **SQL Editor** → New query, paste, **Run**. The data stays in place; it can be run any number of times.
3. F5 on every computer. The line in Users → Cloud goes away by itself.

**Password and PIN.** The server gives the password fingerprint only to a computer where someone with Users is signed in, and the PIN also
to computers with Production or Shipping. On the others a station sign-in by PIN does not work: “This computer needs Production access”.

### If the server is in trouble

Whatever happens to the server, every computer keeps its own database in the browser: do not clear or reinstall anything.

- **A copy for every day**: Users → Data → **Export JSON** — one file with the whole database and the archive (administrator;
  the archive comes from the server, so a connection is needed). Keep it not only on this computer.
- **The server does not respond for a while** (Offline, Server is busy, Server is full) — keep working: changes wait and go out
  by themselves.
- **The server is lost or damaged** — a new Supabase project, then:
  1. Authentication → Users → **Add user** — one login first, yours. Then run `tools/supabase/schema.sql` (from the repository) in the SQL
     Editor: the only login of an empty server becomes the administrator. Everybody else's logins come after that.
  2. On one administrator's computer: Users → Cloud → **Stop sync**, then Users → Data → **Import JSON** — the latest copy. If
     that computer's own database is newer than the copy, Import is not needed.
  3. **Connect server** — the new project's address and key, sign in, **Upload this database**. Wait for “Synced”.
  4. On the other computers — Stop sync, Connect server with the new address: the database downloads by itself.
- Changes that are neither in the copy nor on the computer from step 2 are still in the browsers of the others: before step 4
  make an Export JSON on each and keep the file.
- Walk through these steps once in advance, on a trial project (22 Dec 2026).

### Archive

Finished work (shipped and fully paid, after 3 months) goes to the archive; with a server the archive lives only there
and opens on request (owner, 22 Oct and 1 Nov 2026). With a server one computer a day sends work to the archive — one
with rights to every section; the others wait (24 Nov 2026).

An archived order is **locked** (owner, 14 Dec 2026): prices, taxes, price lists and works in Data can change and
materials can be deleted — the order's total, invoice, work order and drawing stay as they were, with the same names.
It can always be opened, but only to look and print; work starts with a new order — the **Copy** button. Only **NCR** and
editing its payment in Finance bring the archived order itself back to work.
