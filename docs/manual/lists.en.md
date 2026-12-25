# Lists — one look everywhere

Every list in the ERP works like Sales: Optimization, Production, Shipping, Finance, Purchasing, Inventory,
Customers, Agents, Users and Data.

## How a list works

- **Top row** — actions on the ticked row (Open, Edit, Hold, Invoice, Terms, + Add, Count…), the period and search
  on the right, the main button (+ New …) last. A button that does not fit the ticked row is grey.
- **Pills** — the sections or quick views of the screen (in the same place on every tab); statuses and the date are
  in the same row.
- **Tick a row** to act on it; right click gives the same actions where the screen has a menu. A double click on a row
  in Sales and Customers opens it.
- **Gear** (left of the headers) — Columns: tick to show, untick to hide, drag to reorder; Standard view and Reset
  widths.
- **Excel** — the first item in the gear menu of every table (owner, 8 Nov 2026: "it is inside the table and is about
  the table"). An `.xlsx` file: visible columns in screen order, rows after filters, dates and sorting — the same as in
  the table, also after a screen pill (Delivery — a truck, Not on a truck); at the bottom, totals of the columns that
  sum in the footer, and the row count in the first column without a sum (Total as the first column keeps its sum). Numbers as numbers, money with two decimals,
  dates as Excel dates, the first row frozen with Excel filters. In Sales: rows ticked — only they go to the file. File
  name — the table and the date (`sales_2026-11-08.xlsx`).
- **A long list** (Sales, Production, Shipping, Finance, Optimization queues, Sheets and Stock) draws what is visible at once, up to 400 rows when
  idle, the rest as you scroll, so a click does not wait for the whole year. Browser search (Ctrl+F) and printing the
  page see only the drawn rows — find an order with the quick filter or the list search; Excel and the footer totals
  always cover every row.
- **Header** — the ▾ arrow left of the name: filter, condition and sort of the column; drag the edge of a header to
  change its width, drag the header to move the column. Widths and order are kept in this browser, per list.
  One rule in every table, as in Excel: drag an edge — only that column changes, the columns to its left stay put,
  those to its right shift as a whole; no column shrinks by itself. A table wider than the screen: the columns nobody
  widened by hand shrink (not below their header) when the whole table then fits (27 Nov 2026) — the widest first (Email, Makeup), while numbers, amounts and dates stay
  whole (25.12.2026); if not, it scrolls
  sideways; a column that must not be cut (a field with its tag, two lines of a size — Step and Size in Stations) does not
  shrink below its own width; a narrower one leaves empty space at the end. Until widths are touched, the table is full
  width and columns take their room (12.12.2026): a column is not narrower than its header and its text (over
  360 px — “…”, the full text on hover); the rest of the screen goes to the text columns (Customer, Status, Glass…) in
  shares of their text, at most 2.5 times it; what is left goes to all columns in shares. Numbers and dates keep their
  size; a column of checkboxes only (Active) does not grow. Reset widths in the gear returns to this view.
  The widths stay while the data, the columns and the window are the same: a checkbox or going to another section and back does not move them.
- **Row buttons** (×, Edit) are always shown whole, without “…”. A field in a table row is at most 480 px wide, a
  number field 140 px, on the right under its header. Fields in one row of a Data or customer card are one height; a
  colour swatch (Muntin bars, the form builder) is a square as tall as the field with the same border, not the browser's
  own box (13 Dec 2026). The hint of an input field is grey inside the field (“Manufacturer's code”, “no rounding · In
  the work's unit”), not a line under it; hints of drop-down lists and figures the system works out (Nominal: 4.4 mm) stay
  under the field.
- **Alignment** — one rule in every table, set by the column type: text and dates (Customer, PO, Status, Due,
  Makeup…) on the left, numbers and money (Units, Area ft², Ready, Total, Balance, Qty, days…) on the right, as in
  Excel and in accounting: digits line up (cents under cents), and SUM at the bottom sits under its column. The
  header “▾ name” sits where the column's content is: on the left for text, on the right above the digits for
  numbers. Widen a column — the content stays at its edge, the empty space is on the other side.
- **Quick filter** — click a column name: a field takes its place and filters as you type (Starts with — “76” finds
  76025; for dates “Oct” or “2026-10”). Enter or a click elsewhere leaves the typed text in the header in green, ▾ in
  green; clear it to remove the filter. Another condition (greater, less, equal, Contains…) is in ▾, and the header
  shows its sign: “> 1000”. If values are ticked in ▾ or a date column has a period (Last 30 days and so on),
  clicking the name opens ▾. Esc closes the field. One click anywhere on the name is enough; dragging the header
  moves the column and opens no field. What you type belongs to its table: go to another section and the filter stays
  with that table, no field appears in another one.
- **Freeze** — the pin in the Sort row of the column menu: the column moves to the left and stays when the table
  scrolls sideways; its header shows the pin, the edge of the frozen columns has a shadow (text goes under them).
  Click again to unfreeze; Standard view unfreezes all.
- **The header** of the table stays on top when the list scrolls down.
- **The totals row** at the bottom: each column has its own cell under its header (Show at bottom in ▾: Sum,
  Average, Count, Min, Max, None). The row count is the choice of the Number column (Packing slip in Shipments):
  Count by default, None leaves the cell empty. Hover the number for the breakdown: orders, quotes, NCR, statuses.
  This is so in Sales, the Optimize and Shipping queues and Shipments.
- **An empty cell** shows a grey dash «–».
- **Rows** have the same height and text size everywhere, as in Sales; a second line of a cell (customer code, legal
  name) is grey on the same line.
- **Total row** at the bottom — the count and the sums of the number columns.
- **Data** — the tree of items is a card on the left; the top row has the ticked row's actions, the search and All
  catalog; the row card opens on the right (Hide preview hides it).
- **Agents** — the people list works like Sales; a row or its tick opens the person below (their orders, + Payout).
  Period and With HST sit in the top row.
- Windows (Activity log, Cut preview), Shipping → Ready, the customer card in Finance (Orders, Payments, Refunds)
  and a person's tables in Agents: column widths drag; the order stays.
- **Every table works like Sales** (owner, 7 Nov 2026): settings in Data too (Trucks, NCR, Stock reasons, Dollies &
  Skids, Setup, Prices, Stations, Data overview), the catalog (glass, Works, Hardware), Production → Stations and
  Terminals, Inventory → Sheet sizes and Consumables, Users. Fields in rows are edited as before. ⚙ Columns also has
  columns the screen did not show (e.g. Manufacturer for glass, Status and At customer for dollies). Windows too (part 2, 7 Nov
  2026): the Packing slip window lines, the dolly / skid window (filter, sort, quick filter; its columns and widths
  stay its own, shared with Columns and the printed sheet), Activity log, the customer card in Finance and Customers,
  Allocate (link rows ▸ under their row), the person tables in Agents, Cut preview, NCR, Skip, Unbatch and sticker
  lines, supplier order and receiving lines, tables in Data cards, Data → Cutting (view only). ⚙ and row checkboxes sit
  in the middle of the first column.
- **Shipping → Ready** is a flat list: a row is an order line with ready units; Customer, Order, PO, Line / Mark,
  Size, Makeup, Skid are columns; the row checkbox ticks its units, Select qty — how many; Create packing slip as
  before. The skid is the Skid column (the link opens the skid window). On a screen under 1400 px Not ready hides (⚙ Columns
  brings it back).
- **Units**, **Glass pcs** and **Area ft²** in the lists leave out cancelled units (25.12.2026).
- **Sales → ⚙ Columns** also has Account, Contact, Currency, Picked up, Payment due, Days late, Hold reason, Notes.
- Boards and windows keep what they do (the dolly board, the truck day, the window of a dolly or skid); only their
  header follows this look.

Section details: [Optimization](optimization.en.md), [Shipping](shipping.en.md), [Reports](reports.en.md).

## Sales: invoiced or not

The Invoice column is shown right after Status, with a ▾ filter like the other columns: **Invoiced** (green) — the
order's Invoice was printed or emailed; **Not invoiced · N d** — the order is fully picked up and has had no invoice
for N days (yellow from 3 days); a dash — not all picked up (In work in the filter). The Not invoiced tab at the top of
Sales shows only those orders; it appears when there are any.

The status buttons (Draft, New, Verified…) sit on a second row, only on All; Today, Due this week, Needs attention and
Not invoiced keep one row. All again hides and shows the statuses.

## On a phone

On a phone (screen up to 600 points) a table shows as rows, like mail:

- **A row** — a circle with initials, the customer (or name) and the amount in large type; status, due date and number
  below. The program picks them from the table's own columns: customer or name, amount (Total, Amount, Balance),
  Status, due (Due, Date), number. An empty due date is not shown; a row without its own name (the second lite of a
  line in Production) takes it from the first filled column. With neither status nor due (Shipping → Ready) the line,
  size and how many are ready go under the name.
- **Tap a row** to open it: the other columns you show, as "name — value" pairs, plus **Open** (as a double click on the
  row on a computer) and **⋯** (the same menu as a right click). Tap again to close. Nothing is lost on a phone — hidden columns
  are in the opened row.
- **The circle** ticks the row; ticked rows are for the buttons above the list (Open, Delete, On Hold, Stickers).
  Buttons that need a ticked row are hidden until one is ticked.
- **Above the list** — **Search** (finds the text in any shown column when you press Search on the keyboard; this
  phone only, until reload), sort **⇅** by a
  column and **↑/↓** to reverse, **Filter** — the column filter from the bottom of the screen, **⚙** — Columns and
  Excel.
- **+ New Sales Order** in Sales is the round **+** button at the bottom right. The quick-view pills sit in one row; swipe them.
- The section menu is at the bottom; **More** opens the other sections in a panel above the tabs. When a section from
  More is open, its name is on the More button.
- An open order on a phone is simpler than on a computer: see "Order on a phone" in the Sales manual; the iPhone back
  gesture works like Close (asks whether to save).
