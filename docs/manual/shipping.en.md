# Shipping

Everything that leaves the shop: what is ready, packing slips, trucks, skids at customers, backorders.

## On a phone

- **Ready**: a second line under the customer — "Line 2 · 34 1/2" × 61 1/8" · 6 ready", so lines of one order differ.
- Tick lines with the circle — a bar "**N selected · Create packing slip**" shows above the bottom menu; the list does
  not move.
- Order number search: the match button is a word, **Exact**; tap for **Contains**, again for **Starts with** (on a
  computer the same mode is the =, ≈, a… sign).

## Who releases glass

- Creating, correcting and printing a PS, Shipped / Delivered, reverting a shipment, trucks and trips — for people
  with the **Sales** or **Shipping** box in Users (owner, 12.11.2026: Sales releases at pickup). Optimization only —
  no ("Sales or Shipping access is required."). The command itself checks this, not just the screen.
- Stations (PIN sign-in): SHIP loading, skid return — no boxes, as before.
- Other sections' actions that change a PS themselves (Skip, unbatching glass, deleting an order) follow their own
  section's rules.

## Glass on Hold at loading

At SHIP a skid with glass of an order on Hold does not load: the screen says **ON HOLD · ASK THE OFFICE**, the hold
reason and the glass numbers. The driver asks the office (owner, 19.11.2026: “if it presses YES, it is the office's
responsibility and the loader's”). The office agrees — **Release** on the order (the order's log shows who), the driver
scans the skid again. The office keeps the hold — the glass is set aside: at SHIPR pick another skid and scan the
glass, it moves; the skid loads without it. After Release the order is Ready again when all its glass is ready.

**A unit was cancelled while it was being loaded.** The office pressed Cancel units the same minute the driver scanned the skid: before Ship a
window says “1 cancelled unit is loaded” with the unit and order numbers. Take it off — Undo at SHIP; send it anyway — **Ship anyway** (28 Dec 2026).

## The screen

On top — the navigation card: only the tab pills Awaiting readiness, Ready, Shipments, Delivery, Skids, Backorders,
Done. Below — the table card: one row with the tab's buttons (Open and actions on the ticked rows), the **Order / PO**
lookup and **Open a trip** on the right; the table, the total at the bottom. In Shipments the signed packing slip scan is in the row above the list.

- **Lookup** — **Order / PO**, the number and a small button in the field: **=** exact, **≈** contains, **a…** starts
  with (click to change). By default an order number is exact, a PO contains.
- **Awaiting readiness, Done** — tick orders: Close order (Done), On Hold / Release, Cancel order. Right click gives
  the same.
- **Ready** — one list: a customer row (address, skids — tick a skid to take its units, click the code for the skid
  sheet), under it the orders and their lines with **Queue** and **Select qty**. Tick a customer, order or skid and press
  **Create packing slip**.
- **Shipments** — packing slips of a day: pick the day with **Date** on the right of the filter row (Pick a date, All
  time). Columns include **ft²**, **Weight kg**, **Glass** and **Balance**.
- **Delivery** — all stops of the day in one list; pills by truck, Not on a truck, Pickups. Tick a stop: Move up /
  down, Off the truck. The truck of the pill or of the ticked stop shows its load, **Driver**, **Trip sheet**, **With
  packing slips** and km. Km remember the route: change a packing slip or shop address, the order or the set of stops —
  "stops changed" appears, press **Recalculate km**. A packing slip without a truck has **Choose truck** in its row.
- **Skids** — skids at customers, one row each; the customer is faded when repeated. Tick a row: **Checked**, **Skid
  from …**. Click a skid code to see what went on it. **Over 30 days** pill.
- **Backorders** — what is left of each line, its glass (**Order Items**) and where it is in the shop.
- **Done** — one row per order, as in Sales; the **Order Items** column is on by default (in Awaiting readiness turn it on in Columns).

Skids, Backorders and Delivery have the gear (Columns: add, remove, order), a filter in every header, width and order
by dragging the header, and the total at the bottom — like Sales.

The dolly / skid window: **#1** (put on first) is on top; widths and order of its columns drag in the header; Columns
adds or removes them.

A cash customer's order with a balance: before a PS, its print and Shipped — the balance window. **Take payment** —
only with the Finance box, **… anyway** — always; pressing it writes a **Released with balance due** line to the order's
Activity log ([finance.en.md](finance.en.md), "Release with a balance due"). People
without Sales, Finance and Commissions see **Balance due** with no amount: their computer holds no prices or payments. Once accounting
records the payment, the warning goes away by itself (25 Dec 2026).

## The packing slip form

The sheet is built from a template in parts: the top of every page (company, PACKING SLIP, the number with its barcode,
customer, date and method, address), the top of the first page (corrections after Unbatch), the table by order (Line /
Mark, Size, Makeup, Ordered, Before, Now, Back order, Skid), the totals (skids and weight, the note, Received by /
Signature, Date and time, skids remain ours) and the bottom of the page (number · page / pages). The default template
prints the same as before. The form is edited in the
form builder: Data → Company & print → **Forms** (manual `forms`).

## The skid sheet

After the packing slip — one sheet per skid. On top **SKID CONTENTS · packing slip number**, the skid code large with
the units and weight beside it; the top right corner keeps a place for a QR code (empty for now). Below, two panels:
**From** (us) and **To** (customer, address, date). Then the table by order: orders in the order they started going on
the skid, lines by their place on it. Column **#** — the places (#1 went on first, "#6–9" — four units in a row), then
Line / Mark, Size, Makeup, Qty, kg; at the bottom **Total** and "#1 went on first.". Places come from the scans onto
the skid at print time; if a unit has no scan, the # column stays empty and lines follow the order.
