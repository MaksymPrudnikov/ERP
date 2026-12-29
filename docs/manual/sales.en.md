# Sales

Orders and quotes: customer, makeups (what a unit is built from), lines with sizes, work and price. This page covers
the price windows people edit most: order surcharges, line services and how a makeup is written.

## Order on a phone

Owner, 30.11.2026: "the order must be simpler, as simple as possible — qty, width, height, shape"; MU stays to pick
another makeup. On a computer the order does not change.

- **Header** — Customer, Customer PO, Due date. Priority, Delivery, Currency and Branch are one line
  "Normal · Delivery · CAD — **Details ▸**"; tap to open. A view-only order shows them right away.
- **Makeups** — the **A**, **B**… pickers and **+ Makeup**. The makeup editor (lites, spacer) opens with a tap on the
  picked makeup (▸); tap again to fold; a tap on another makeup opens that one.
- **Lines** — **# · MU · Qty · Width · Height · Shape** across the screen, nothing scrolls sideways. Above the lines
  only **+ Line**. A tap on **#** opens the whole line: Set, Mark, Services, areas, prices, Notes and delete (×), with
  labels; tap again to fold. Columns, Surcharges, Services & prices, Edgework Sets, Paste Excel, +10, line filters
  and Charges are on the computer.
- **Totals** — a column: Subtotal, charges, Total.
- **Close and Save (Update)** — a bar above the bottom menu, always in one place; Documents, Copy, Recut, NCR stay in
  the header.
- Fields on a phone use 16-point text: smaller makes the iPhone zoom in on a tap.
- **2D sketch** is not drawn on a phone — a finger is too clumsy for it: Shape type does not offer it and a saved sketch
  has no Edit. A saved sketch shape and its drawing are shown; draw on a computer or a tablet.

## Order header: Priority and Due date

Owner, 17 Nov 2026: Priority comes first and sets the due date by itself.

- First **Priority**, then **Due Date \***. Priority sets the date: **Normal — 7, Rush — 3, Critical — 1** business
  day (Monday–Friday, holidays are not counted). The numbers are edited in **Data → Setup → Due date**.
- A new order gets the date at once, from the day it is created. A copied order also counts from the day the copy is made, by its Priority (owner, 18 Nov 2026), not the original's past date. An order
  from a quote — from the conversion day; a future date written in the quote stays.
- The date can be changed by hand. Changing Priority again counts the date anew from today — a hand-set date too.
- **A due date in the past** (2 November typed for 2 January) asks “Due date … is in the past”: it can still be saved. A
  late order that keeps its old date is not asked (25.12.2026).
- **An order without a Due date is not saved**: “Enter the Due Date.” A quote does not need one. An NCR remake order
  has no due date (it is not in On time %) and is saved without one.
- Example: an order created on Friday 20 Nov — Normal → Tuesday 1 Dec, Rush → Wednesday 25 Nov, Critical → Monday 23 Nov.

### Due date calendar window and shop load

Owner, 7 Dec 2026: no hint under the field — “in the calendar window itself”.

- A click on the Due date field opens the ERP calendar window (the date can still be typed). **Pink** working days are
  already taken by the shop load, **green** ones are available; the day the order is ready by load is outlined and marked
  **load**. The chosen date is filled green, on a taken day — **red**: very tight. At the bottom — **Ready by load** with the
  date (and “late” if the due date is earlier). Hover it for the station that sets it and the days of queue.
- How it is counted: the order goes behind more urgent ones (Critical → Rush → Normal) and behind orders with a Due date not
  later than its own; a new order or a quote — by the date of its Priority. At every station of its route — the glass ahead
  plus its own, divided by the station's speed (glass per working day over 30 days); ready — by the slowest station, in
  working days Mon–Fri from today. Holidays are not counted. No scans in 30 days — “No load data yet”.
- A click on a day writes it into Due date; Escape or a click outside closes the window. A view-only order does not open it.
- In Sales the **By load** column (⚙ Columns) — the day ready by load; later than Due — red with **late**. A shipped or archived
  order and a quote show “—”.

## Cost and margin (Cost & margin)

Owner, 7 Dec 2026: cost of goods for now; the same column in Sales for all orders; not everyone may see it.

- Visible **only with the Cost & margin box** (Users) and to the administrator. Without it there is no pill and no column.
- Next to the order or quote status — a small pill **Margin 35%**. Click — a small window: **Glass** (ft² of sheets used for
  the order's ft² of glass), **Recut**, **Laminate film**, **Materials** (spacer, sealant, gas), **Cost**,
  **Sales · before HST**, **Margin** and, with a target in Data → Setup, **Target 35% · −7.0 pts** (amber — below it).
  × closes it. Green — a margin, red — a loss, yellow with “?” — something has no purchase price (the window says what).
  **≈** — an estimate: the order is not cut yet, or the sheet price came from a supply point of another size (est. price).
  An order not in CAD — the pill **Cost …** with no margin. An archived order open for viewing shows its numbers from the
  day it left — “As archived”.
- Order lines: columns **Cost** and **Margin** are turned on in **Columns** (hidden by default). “incl. Recut” — Recut glass
  is in the line cost; “est.” — an estimate. Cost and Margin are never printed.
- Sales: columns **Cost**, **Margin $**, **Margin %** — in ⚙ Columns. The total under Margin % is the margin of all rows
  (Margin $ over sales), not an average of percents. An archived order keeps its numbers from the day it left — a date
  filter for last year shows the year's margin; Excel from ⚙ exports these columns.
- A big list with the Cost / Margin columns (a year without the archive) counts cost ahead in pieces: until then the
  cell shows “…” and the total “Cost · N%”, the browser does not freeze; what is counted is kept until a write. A note
  (Notes) or On Hold in the list forgets the cost of its own order only — the other numbers are not counted again.
- Order totals (Total, Receipts, Balance) are counted in idle time right after F5: Sales opened a second or two later
  does not count them.
- After an ERP update that changes how work quantities are counted, older orders in work get fresh quantities on their
  own 20 seconds after opening — as Save does; totals do not change, the Activity log and the edit date stay the same.
  With the server connected, one computer does it (if it is switched off, another one takes over in half an hour and does
  what is left); the others get the orders by sync.
- **Partial** — something has no purchase price: the order cost is **unknown**: the pill reads **Cost … ?** (no margin), the
  window shows **Margin — · Partial**, order lines show Margin “—”.
- In Sales, Cost shows the known part with an amber
  Partial mark (hover — what is missing), Margin $ and Margin % — “—” with Partial; the order goes into no totals,
  sorting, Excel, archive or margin report: otherwise Cost 0 would give a 100% margin. **est.** is an estimate and goes into the totals.

How it is counted:
- **Glass** — by the batch cutting: a sheet costs the ft² price of its supply point (Data → Supply points, with freight) ×
  the sheet area minus pieces sent to stock (S-). **The whole batch shares the waste** (“batch percent”, owner, 8 Dec
  2026): the sheets of one glass of the batch are added up, and all its glass (and Recut) shares the sum by area. Example:
  two sheets at $173.33, order A 78 ft² fills the first, a small lite of order B 12 ft² is alone on the second — A $300.44,
  B $46.22 (not $173.33 each). One sheet without a price — Partial for all glass of that glass in the batch.
- **Supply point** — of the same supplier as the sheet in the cutting plan: the same size, otherwise any size of that
  supplier. Another supplier's price is never taken: Partial “No price · 6CLEAR · QA Glass · 130×96”. An old plan with no
  supplier — the same size, otherwise any point (then est.). A deleted point stays whole in the Data log: orders cut
  before the deletion are counted at its price.
- The price is **on the day the batch is cut**: a price change in Data does not change old orders (the Master Data log keeps
  the old one). Materials and film — on the same day of the order (its first batch); before a batch — today.
- **Recut** is a production loss: its glass is in the cost of its line, with no money for it.
- **Before a batch** (a quote, a new order) — an estimate: glass ft² / Used % × today's price. Used % — of this glass over 30
  days (from 10 sheets), otherwise the shop average over 30 days, otherwise this glass for all time, otherwise the shop
  for all time. After the cutting Build — by the cutting, not an estimate. Bought glass (no “We cut it”) — price × ft², no
  waste.
- **Materials** — the surround recipe of consumables stock × the purchase price per foot of spacer or kg (packs — through
  “per pack”).
- **Laminate film** — the purchase price per ft² of one 0.38 mm layer (as the sale price) × the unit area × the film
  layers of the makeup. Bought by the roll — set the ft² in a roll as “per pack”; another unit shows “Price unit”.
- **Sales** — the order amount before HST, without the skid deposit; per line — Line Total in the same share.
- **Overheads** — Data → Setup, per month; they are not split over orders. Sales, the Created filter: hover the totals of
  Margin $ and Margin % — **After overheads** for those days: per month × days / 30.4375 (the average month 365.25 / 12).
  Only From — up to today, only To — from the first order of the list, no filter — from the first to the last order. The
  list narrowed by anything else (customer, sales rep, status, quick view) — no hint: overheads belong to the company,
  not to a customer.
- **By month** — Reports → Sales → **Sales · margin by month** (Reports, section 5.4): the same order numbers by the month
  they were created, overheads and after overheads. Cancelled orders are not sales there — in Sales their margin is in the
  totals until the statuses are filtered.
- Not counted yet: a broken sheet (it is in Reports → Plan vs actual).
- **All money is CAD** (owner, 8 Dec 2026): a US customer's price is entered in CAD, USD is only shown. An order in another
  currency has no margin (pill “Cost …”, not in the Sales or report money); a purchase price not in CAD — Partial.
- Example (test base, sample material prices): order 76006 — glass 1,920.89 (713 ft² of sheets for 565 ft²), Recut 294.67, materials 552.96 → Cost 2,768.51;
  Sales 4,280.24 → Margin 1,511.73 · 35.3%.

## Save: limits and questions

- A line takes up to **10,000** units and up to **999″** width and height: above that Save stops and names the line.
  Above 2,000 it asks “Is this right?” (owner, 24 Nov 2026).
- A new order with a PO already on another order of the same customer asks “PO … is already on order …”: most often it
  is a duplicate. The same question comes when the PO of a saved order is changed and at Convert to order (25.12.2026). The second click of a double Save no longer presses the **Copy** that appears.
- **Convert to order** of an expired quote asks “Prices on quote … were valid until …”: make the order at these prices
  anyway, or press Cancel and update them (25.12.2026).
- **Width** and **Height** take millimetres: “914 mm” → 36″, to 1/16″, as in Paste Excel; without “mm” — inches (25.12.2026).
- An order open in two tabs: Update in the tab that is not writing takes over and saves on the first click.

## Order note (Notes)

- The **Notes** column in the Sales list stands right after Invoice. Narrow (100 px), two lines of text; if it
  does not fit, hover to see all of it.
- Typing is in its own window: **click the Notes cell** or right-click the order → **Note…**. Save writes the note at
  once without opening the order; the change shows in the order log (Activity log: Edited · notes).
- The same field is **Order Notes** at the bottom of the order form.
- **Only the office sees it**: neither customer forms nor the Work order print the note (owner, 24 and 28 Dec 2026). To print it this
  time — Documents → ✎ Customize → **Order notes**.
- **Notes of an order line** are for the shop (“do not stack flat”): printed on the Work order and the drawing, never on
  customer forms (25.12.2026). On a sticker they come with the `{Line: Notes}` field.
- On screens narrower than 1560 px the column hides like other narrow columns (⚙ Columns brings it back).

## Shape opens clean

Owner, 17 Nov 2026: the Shape window should not remember the previous one. Every entry to Shape — from an order line,
a lite, NCR / Recut, the library — opens the Designer tab with all panels closed, Show in back to the units
of the drawing and no mark waiting for a place.

## Selecting rows

Shift+click selects rows from the last ticked one to this one — in order lines, Optimization → To batch and the lists.
There is no hint about it on screen (owner, 17 Nov 2026).

## How a makeup is written

A makeup in the strip above the lines, in an order line, on a sticker, packing slip, invoice and Work order is one
line: lites joined by " / " with the cavity (spacer and gas) between them.

- Plain glass — its name: inside (Sales, shop, drawing) the Short name, to the customer (documents, packing slip,
  sticker) the Name. Documents add the heat treatment: `T`, `T+HST`, `HS`.
- **Laminated** (owner, 8 Nov 2026, variant B1) — `LAM`, total thickness and the build in brackets: glass +
  interlayer + glass. Example: `LAM 12.76 (6CLEAR + 0.76 EVA-CL + 6CLEAR)`; in an IGU the same text stands in place
  of the lite: `6E180ESC / 17/32 Black Warm Edge ARG / LAM 12.76 (6CLEAR + 0.76 EVA-CL + 6CLEAR)`.
  - Thickness is nominal: 6 + 6 + 0.76 = 12.76 (how the glass is called), not measured.
  - A 3–4 glass laminate reads the same way, in order: `LAM 25.14 (6CLEAR + 0.38 EVA-CL + 6CLEAR + … + 6CLEAR)`.
  - Interlayer — the thickness of all its layers (2 × 0.38 = 0.76) and its code; the customer sees its name. The
    drawing says the same: `film: 1.52 mm EVA-UC` — the total, without the layer count.
- **Frit** — patterns 2 x 2 square, 4 x 4 square, 2 x 2 diamond (a 2″ × 2″ diamond: 2″ along a row, rows 1″ apart
  and shifted), 4 x 4 diamond (a 4″ × 4″ diamond) and Custom by the silk screen sheet. On the drawing the pattern
  sample sits in the middle of the glass (on the right if it does not fit), W / H to the first dot are large; the
  frit code is not repeated: `FRIT-CER White #1` (27 Nov).
- The makeup code in the strip (A, MU-2…) always stays on one line; a long description ends with an ellipsis.

### Lite type and glass side

- Lite **Type**: Uncoated, **Tinted**, **Patterned**, Low-E, Reflective, Frit. Tinted and Patterned are uncoated glass
  with that Substrate on its card; the section shows when the manufacturer and thickness have such glass (21 Dec 2026).
- **Direction** — where the pattern goes, for glass with **Pattern on the sheet** set in Data. The column appears in the lines when the order has
  such glass; a unit with two patterned lites has two arrows, plain glass has an empty cell. ↕ — along the height, ↔ — along the width. A
  click on an arrow changes the line, or every ticked line if lines are ticked. The ↕ ↔ buttons in the column head go to the ticked lines,
  or to every line the filter shows if none is ticked. For a shape, the Shape window has Direction in place of Orientation: **Pick edge** (a shape from
  DXF or 2D sketch) — click a side: the shape lies down on it, the pattern follows it, and the cut and ft² go by the lying shape. ↕ and
  ↔ bring it back as drawn. The pattern is drawn only on the Production Drawing; the sticker says “Pattern ↕ 72″”, the customer's paper “Pattern
  along height”. In a batch the direction is locked, like the size (22 Dec 2026).
- **On Surface #1 #2** (#3 #4 on the second lite) appears for Low-E and Reflective and for any glass whose card sets
  **Coated side** — a pattern, etching, your own coating. The chosen face is hatched in the drawing sheet scheme and
  shows on the sticker and route as `#3`, in the makeup description as "coated side #3". On a laminated ply — outside
  (#N) or into the film.

## Laminated from 3–4 glasses

- A **Laminated** lite is Outer ply, interlayers, Inner ply. **+ Add ply** under the stack adds a middle glass
  (Middle ply) before the inner one: triple — 1a · 1b · 1c, quad — 1a · 1b · 1c · 1d. Four is the limit — the
  button turns grey.
- A new middle glass copies the outer one (glass, heat treatment); its coating faces the interlayer; a middle glass
  has no frit. After every glass there is its own interlayer gap ("INTERLAYER 2 · 1b / 1c") with its own
  **+ Add Film**.
- **×** on a middle glass removes it with its interlayers; the next middle glass takes its place.
- Arrissing and polishing of the plies before lamination are charged per ply. **Lami Polish** and **CNC Lami Polish** are a rate per
  inch for every panel (glass) of the unit, however many: 0.28 × 2 = 0.56 per inch on a double, 0.28 × 3 = 0.84 on a triple,
  0.28 × 4 = 1.12 on a quadruple; the invoice line reads "Lami Polish · 3 panels", the inches are the perimeter once.
  Each glass is priced by its own thickness from **Data → Works → Lami Polish**: keep one price for any thickness there or switch
  on bands (for example 6 mm — 0.28, 8–10 — 0.38, 12–19 — 0.42). The glass rates add up: 6+6 — 0.56, 10+10 — 0.76,
  6+10 — 0.28 + 0.38 = 0.66 per inch. Anything else — change the rate on the Sales order line.
- The lite price is the sum of all glasses and interlayers; cutting, route, drawing and sticker go glass by glass.

## Shape area — by the cutting rectangle

Management, 9 Nov 2026: shape glass is billed to the customer by the rectangle it is cut from, not by the shape's
bounding size.

- The cutting rectangle comes from the shape cutting module: finished size plus the **Safety Border** on its sides.
  The module puts the border where an edge is angled or an arc (by thickness: 3–8 mm — 1″, 8–15 mm — 1 1/2″); a
  side lying on the bounding edge gets none. The border is edited in the shape itself (Shape → Production → Safety
  Border) — billing takes the same number. The CNC grinding allowance (1/4″) lies inside and is not added.
- Each side up to a whole inch, area up to a tenth — the same as a rectangle.
- Example: raked 40 × 60 (short side 54), 6 mm — border on top 1″ → 40 × 61 = **17.0 ft²** (16.7 by the bounding
  size); 10 mm — border 1 1/2″ → 40 × 61 1/2 → 40 × 62 = **17.3 ft²**.
- CNC processing (polish and so on) — by the shape contour, up to a whole inch, as before.
- A difference up to 1/256″ is neither an inch nor a slope: 42.0001 is sold as 42, and such a side gets no border (2D sketch, Dec 4, 2026).
  The same for edge-work inches (Flat Polish, arris, Lami Polish, CNC) and mirror sealant: a shape 42 × 30 with a point at
  30.0001 — Flat Polish 144″, like the perimeter (before Dec 5, 2026 it was 145).
- A shape is anything that is not a rectangle, DXF and 2D sketch. A rectangle with holes, cutouts and radii — by its size.
- **Heat Soak** counts by the W × H rectangle of the shape, however it was entered: a 60 × 48 triangle is 20 ft². **Sandblast** and
  **Mirror backer** count by the area of the glass itself (10 ft²), **Mirror sealant** by its edge; the same for DXF and 2D sketch (Dec 23, 2026).
- A radius on a corner next to a notch does not change the cutting rectangle: 48 × 60 with a notch and radii is cut from 48 × 60.
- In the line, under the Rounded Area number — `cut 40 × 61`; the area window (click the cell) shows the math:
  finished size + border by side → cutting rectangle.
- An order created before 9 Nov 2026 still counts by the bounding size — its amounts do not change.

## Shape: Safety Border — the shape's cutting border

The line's shape editor → Production view → **Safety Border** block. It is spare glass around the shape for safe
cutting and breaking along angled edges and arcs. It is not part of the cut contour: the layout keeps this room on the
sheet.

- **Base** — empty = **AUTO** by thickness: 3–8 mm — 1″, 8–15 mm — 1 1/2″, from 15 mm — 3″. A number in Base is
  an **OVERRIDE** for all angled edges of the shape. Laminated glass goes by the **ply** thickness: every glass is broken on its own
  (6+6 — 1″, 8+8+8 — 1 1/2″).
- The field at each edge is that edge's own border, empty — as Base. A straight edge on the bounding edge gets none
  by itself (OFF), but a number typed into its field goes on that side. **Reset** returns everything to AUTO.
- The border lies on a side of the bounding box (left, right, top, bottom) from the farthest point of the angled
  edge, at 90°. An end of an angled edge that reaches a side of the bounding box pushes that side too: a triangle's
  apex gives a border on top (25 Nov 2026).
- Where the shape **lies on a straight edge** there is no border if the other side of the same corner already gives it to
  the angled edge (18 Dec 2026): a trapezoid, a rail, the 53 1/16 × 42 3/4 shape on its 41 1/8 edge — 0 at the bottom. It stays
  for an arc, for an edge that rises less than the border (1″ on 6 mm) and for a number typed into the edge field.
- The same border gives the cutting rectangle for billing ("Shape area" above): an edit here changes both the
  layout and the billed shape area.
- Next to it — **Cutting allowance** (CNC stock per side): the piece is larger than finished by the edge removal; it
  is not part of the billed area. Up to 10″.
- **A sharp corner** is cut as in Perfect Cut (Dec 22, 2026): the allowance is added on every side, the tip gets longer until the sides
  meet and is not cut off. A 96 × 12 transom, 10 mm, 1/8″ polish, is cut 98.133 × 12.267. A corner sharper than 3° is refused, and ERP
  says which corner it is.

## Found in the drawing — work from the customer’s drawing (Dec 23, 2026)

- Load a DXF: if ERP finds a **Hole**, **Notch**, **Half hole** or **Cutout**, Fabrication opens with the **Found in the drawing** box. For
  a 2D sketch and a Custom shape the box waits on the Fabrication tab, and the cut is orange with a number on the drawing. The number is the same.
- **Holes of the file** are the first row, by diameter: “9 pcs · Ø 7/8”. Before Add to Services they are on the drawing and in the Finished
  DXF, but not on the invoice or in the route. Unticked means it is not a hole: the circle leaves the drawing. After Add they are cards.
- A row has a picture of the cut, the type of work as a list, the size, the side and the price as on the invoice: for each glass of the unit, by the customer’s price list and the order prices. The type is written once:
  change it, and the name on the drawing, the price and the total on the button change. Equal cuts on one side are one row (“2 pcs”).
- A cut on the edge is **Notch CNC**, **Notch by hand**, **Hinge**, **Clamp** or **Patch**. In the file they are the same lines, so ERP
  compares the size with the cutouts of the hardware library (to 1/32″): a hinge size gives Hinge, a clamp size Clamp, a patch size Patch;
  no match gives Notch CNC. The matching models are in the hint of the list. A model without cutout numbers (clamps SCU4, UC77, Zoom,
  ZenZone) cannot be found: enter its cutout in **+ Clamp** → **✎ Edit**. A cut wider than 12″ or with steps is always a notch.
- **Two cuts side by side** (a zigzag, stairs, a stepped slot) — each has its own row and its own size, taken from its two walls; the same
  numbers are on the drawing: “NOTCH 8 × 7” and “NOTCH 7 3/8 × 7 1/16”. The price is per cut, as before (27 Dec 2026).
- **The label of a cut on the drawing** (NOTCH, CUTOUT, HINGE…) works like any number: click it for **A− A+ ↻ Hide Reset**, drag it or use
  the arrow keys. Its place and size stay with the shape and print the same way. **Show** in the Hidden strip brings a hidden label back; the
  work, its price and the route line do not depend on the label (27 Dec 2026).
- A half hole is **Half hole drill** (price of a hole of that size) or **Half hole CNC** (price of a notch); next to a notch it starts as
  CNC, a single one as drill. A cut inside the glass is **Cutout**.
- **Cuts on the edge are measured to their centre**, like a clamp placed in ERP: two hinges on 78″ are 9 1/4 · 59 1/2 · 9 1/4. A half
  hole too. Click the number: **centre** or **edge**. A cut wider than 12″ is measured to its edges. Only for a DXF file.
- **Add to Services** puts the work on the invoice and in the route, and the box closes. The name and size of a cut stay on
  the drawing until you hide them. An unticked row is not
  needed. **Not now** folds the box and adds nothing.
- **Save revision asks** when something on the drawing is still not decided, with a list and prices: **Add and save** adds the ticked work and
  saves, **Save without them** saves without this work, **Back** returns to the form. The same for a **Recut** drawing. Save of the order reminds
  about what was saved without the work, but not about a line that is already in a batch.
- **You change the 2D sketch or Orientation** — the added work stays with its cut. A cut is removed — ERP says so.
- Added work is listed below in the same rows: change the type, or remove it with **×**. The × in the line Services window does the same: the work is not needed, and Save does not ask about it.
- **Replace** starts the box again: ticks and types of the old file do not go to the new one.
- **A hinge, clamp or patch already placed by hand** at that cut (on its wall or up to 1″ from it): the box does not offer it, and the invoice has one work. DXF and 2D sketch.
- **Price 0** in a customer’s price list is a normal price, and ERP does not ask about it. An empty price leaves the order incomplete.
- In laminated glass and sealed units the work is charged for each glass, like a hole. A cut corner is not offered: the table cuts it.
- **A cutout inside a DXF** is loaded exactly as in the file: straight, slanted or curved, in straight and slanted glass. The drawing
  has its size, R and the distances from **the centre of the cutout** at 90° to the two nearest sides of the glass (as for holes; the centre
  has a cross, and for a slanted cutout it is the centre of its size, 16 × 12); a slanted cutout also has the length of
  each side, measured to the corner without the radius; the Finished DXF has it on the CUTOUTS layer, and the table does not cut it. Circles inside the cutout are its corner drilling, not holes. A circle
  across the edge of a cutout is refused: join the lines into one outline.
- **ERP says what it cannot read exactly** (29 Dec 2026): a block that is not in the file, blocks nested too deep, a REGION, a broken number — the file is
  not loaded and the window says why. More than 20,000 objects is a whole drawing, not one glass: save one glass.
- More than six holes: the drawing says “12 × Ø 7/8”, sizes are shown for the picked hole; **Show** in its card keeps them on the print.

## Pasting rows from Excel (Paste Excel Rows)

- Columns — Qty | Width | Height | Mark: select a block in Excel, click a cell of the window and paste.
- **Units in | mm** in the window header. In **mm** Width and Height are millimetres: the window converts them to
  inches to 1/16″ with the same formula as in Excel, `=ROUND(mm/25.4*16,0)`. The Result column shows what came
  out: "mm 762 → 30 · 2045 → 80 1/2". A fraction like "30 1/2" in mm is a row error. The choice holds while the
  order is open; a new order starts in inches again.
- Thousands separator in mm: "1,042" and "1.042" are 1042 mm (no glass is 1 mm); a fraction is "915,5" or "1,042.5"
  (owner, 01.12.2026: a customer sent mm with commas and the glass came in at 1/16″). Text from an email with spaces
  ("4 1,042 2,512 CW102") is not split into columns at the commas.

## Cut preview

Tick orders and quotes in the Sales list and press ✂ (or right-click → Cut preview). The window lays them out with the
same engine as a batch and **saves nothing**: close it and the preview is gone.

- **Sheets** come from the glass supply (Data → Glass → Supply points), from stock (as many as are free) and the shop
  sizes (Data → Cutting, added to every glass).
- **A one-off size** — the row under the sizes: length × width, **+ Add sheet size**, marked **this preview**, × removes
  it. It lives only in this window — not in a batch, not in Data. A built preview resets by itself.
- **No sheet size** — the glass has no size at all: type one and press **Add and build**.
- **A mix of sizes for a quote** (owner, 01.12.2026): the supplier says which sheets they have — type 2–3 sizes, keep
  them ticked and **Build**. The layout mixes them to use the **fewest ft²** (fewer ft² beats fewer sheets), and the
  **This batch** column shows for each size: sheets · % used · % waste. Price the quote from these rows. One size
  alone: **Reset**, tick only it, **Build**.

## 2D sketch — a shape from your own drawing

- **Shape type → 2D sketch** opens a full-screen window: the table of sides on the left, the drawing on the right. A new sketch
  is empty with the **Line** tool on: a click on the canvas puts the first point. **in | mm** in the corner sets the window units, as in
  Paste Excel: every number of the window (table, labels, bottom line) is in the units chosen, set and calculated alike; mm to a tenth.
  The shape is kept exact, the order line is in inches; angles are always degrees. In mm «5 →» and «(900)» are millimetres too.
  **Clear** — start again. **Save** — the outline becomes the shape of the line, **Cancel** — as it was (asks if something changed).
  When a PC window is narrowed down to a phone, the sketch window closes as by Cancel. Open it again with **Edit** in the «2D sketch» row.
- **Tools** (the letter is the key): **Line** L, **Arc** A, **Spline** S, **Rectangle** R, **Offset** O (a parallel line at a
  distance), **Parallel** P, **Trim** T (cut off a piece), **Extend** E (run to the next line), **Break** B (a kink), **Radius** F,
  **Chamfer** C, **Hole**, **Mirror** M, **Size** D (any size between points and lines, and the place of a hole), **Lock** K, **Undo / Redo** Ctrl Z / Ctrl Y,
  **Fit** Z. All keys — the **Keys** button or «?». Right click on a line, a point or a number — a menu. A notch is Rectangle (or
  Offset) and Trim. **A line:** click the first point and the window opens at once — Length, Angle, Out; the mouse shows
  the direction, type 56 1/8, Tab is the next field, Enter puts the line and the window opens at the new point. A second click (or
  press, drag, release) holds the direction while you type; a click further without a number leaves the line rough (~). A closed
  outline (lines or a spline) leaves nothing selected. A
  rectangle: Width, Tab, Height, Enter. The window stands at the point, off the line; the line follows the mouse smoothly, without a
  number it is put on 1/16″. When all sides are deleted the tool is **Line** again and a click starts a new figure.
- **As in Fusion** (18.12.2026; the line window with the size and the out stays ours — it is handier): near the **middle** of a
  straight side the mouse shows △ and the point lands exactly there; a line end put on the middle stays in the middle when the side
  changes (a grey △ at the point; right click on the point — **Not in the middle**). **Radius** and **Chamfer**: point at a corner and
  the round or the cut shows at once, a click puts the last number with the field next to it — change it and Enter. To take a
  radius or a chamfer away: **0** or an empty field, **Trim** on the round, right click on the corner — **Remove radius** /
  **Remove chamfer**, Delete on the «R 4» label or × in **Corners** on the left — the corner is sharp again. Delete a side and the
  rounds at its ends go with it, a new line comes without them. **Offset** of a
  side of a closed outline starts on **Whole outline**; **One line** is the other button.
- **Holes.** **Hole** — a click: a point of the outline, the middle of a side, where two lines cross, or the grid; Ø in the little
  window. A hole can go on an empty sheet, before the lines. Its place — with **Size** (D), as in Fusion: click the hole, click a side,
  a corner, the middle of a side or another hole (either order), click where the number goes — the field opens, Enter. To a side the
  size is always at 90°, a slanted one too; to a point — ↔ if the number is above or below, ↕ if left or right, otherwise straight.
  The colour is the same as for lines: sizes missing — orange, two sizes hold it — dark, under the mouse and selected — the
  selection colour, outside the glass — red; a click elsewhere clears the selection. A hole measured from another one follows it. An extra size (a third one, a
  second one the same way, a loop) is a **reference**: grey in brackets, it does not move the hole. The sizes are always shown, a
  number drags with the mouse, a click opens the field, empty or Delete removes the size. Numbers and the «H1 · Ø» labels keep
  clear of each other; the witness line starts at the near end of the side. On the left the **Holes** list: Ø, the
  numbers (edit them there), × at a size and at a hole, **Copy** — copies by a step. Select takes a hole (Ø, Copy, Remove hole), so do
  the box and Select all; Delete removes it. The shop drawing shows Ø and the sizes you placed in the window, in the same
  spots (references stay out); with Orientation they turn together with the glass. A hole without sizes shows only Ø. The
  Finished DXF carries the exact place. Move or delete the hole on its Fabrication card and the sizes from the window leave the
  sheet (also for the holes measured from it), the usual position sizes take their place; put it back or save the sketch again
  and the window sizes return.
- **The table of sides.** Length; **Out / slope** — «1/4 →» (the arrow — which way, top/bottom/left/right — at which end), plumb and
  level — straight; **⇄** — the other way; an angle «2.5°» works instead of an out. Angle — with the previous side. A black number is
  set, a **(grey)** one is calculated, **~** is not set. Change one and the rest follows; an extra size stays in brackets. Enter and Tab go to the next cell. The small
  button next to the length: along the line or straight (horizontal, vertical).
- **The size of a side with a small out is straight, point to point.** An angle is on the drawing only if you put it there.
- Plumb and level are dashed lines outside the glass, the out is at the end of the slope, at the corner, as on the shop drawing. The
  arrow next to it is there only while the slope is not visible (without **Slopes ×20**). Any number can be dragged; a click edits it.
- At the bottom — **Fully defined** or how many sizes are missing, overall size, area, perimeter. **Slopes ×20** makes small outs
  visible. With sizes missing it still saves: the outline is taken as drawn. It does not save when the outline is open or crosses
  itself, has a loose piece, or a corner does not fit — the bottom line says which.
- **After Save** it is a regular shape: Edge processing, Hinge, Clamp, Patch, Hole, cutouts, frit, stamp — **along the edge**, on an arc
  too; Safety Border, Inset and the step of a unit, Muntin, mm, Print / PDF, stations, sticker, price. Cut exactly by the sketch; sold
  with each side up to a whole inch (see «Shape area»), a tail under 1/256″ is not an inch. An arc, a radius and a cut corner are one edge each. The sheet header says **2D sketch**.
- **Lite Inset** (step unit; for 2D sketch, DXF and any shape): every point of the lite is no closer to each edge than its inset —
  along the whole side, not only at the corners. Where two neighbouring edges have different insets, the lite's corner is rounded
  by the inset radius around the vertex: a V cut with insets 0 and 3″ — a 3″ arc. An arch, a corner radius and a gothic arch with a
  different inset on the arc and the walls are built. If it cannot be done — a refusal in words: «the inset cannot be kept along
  every edge.» (Dec 5, 2026).
- **Sandblast by surface** (Dec 22, 2026): Fabrication → **+ Sandblast** → **Surface**. The number says which glass is blasted and on
  which side: Single — #1, #2, Double — #1–#4, Triple — #1–#6; in a laminate, the outermost ply. Only that glass goes to SAND; the
  number is on the drawing (frame, glass scheme “SAND #2”, ROUTE), Work order, sticker and in the charges, and the charge is the area of that glass. Two surfaces — add
  Sandblast twice. Full covered / Pattern, place and sizes are in the same card. Old records: Front is the first surface of the unit,
  Back the last one. A shape without an order keeps Front / Back.
- **The work label on the drawing** (Dec 22, 2026): large, in a frame — “SANDBLAST #2” with PATTERN or FULL COVERED below, “MIRROR
  BACKER”, “EDGE SEALANT”; on narrow glass it gets smaller. The sizes to a new label are hidden — the work covers the whole glass;
  if you need them, press **Show** in the card. Text size changes the text.
- **Mirror backer and Mirror sealant** (Dec 22, 2026). The backer goes only on the back of a mirror, so ERP does not ask for the side: the
  drawing says “MIRROR BACKER / BACK SIDE”. The edge sealant goes along the edges, to keep water out from under the silver. Buttons **All,
  Width, Height** and each side: from All, a click on a side picks only that side, the next clicks add and remove sides. The grey band and
  the label are on the picked sides, the price is by inches of those sides. With more than one glass the card has **Glass**.
- **A mirror in the glass scheme**: a thick line and “REFLECTIVE SIDE” mark the reflective side, below the glass are the “Safety backer ·
  BACK SIDE” layer and the sealant sides. A mirror without these works is known by the word Mirror in the name or code of the glass card.
- **Own shape of one glass** (Lites of the unit → **Own shape**): work for one glass of the unit — a hole, a cutout,
  another contour. Open Own shape at that glass and add the work there: only that glass goes to the station and carries it on the
  sticker. Such a glass has its own sheet “Glass: Lite 1 of 2” — in Drawings, in the customer PDF, at the station, in the batch print
  and in Print / PDF ▾ — with its mark and route (Dec 22, 2026). Work on the shared shape belongs to every glass of the unit except
  those with their own shape. **Mirror** (Lites of the unit) mirrors the whole shape — outline, notches, holes, cutouts, hinges, clamps and the stamp —
  or the glass would not match when glued (owner, 29 Dec 2026). Such glass has its own sheet, “Glass: Lite 2 of 2” with **MIRRORED**, drawn as it lies on
  the table; the text stays readable. The unit sheet says “Lite 2 is MIRRORED · see its sheet”. Files: **Finished DXF · Lite 2 MIRRORED** and
  **Cutting DXF · Lite 2 MIRRORED**. **Back to shared** puts the glass back on the shared shape. A Mirror stays and shows next to the shape
  name: the glass is cut as a mirror image of the drawing. An Inset — ERP asks first: an own shape starts from the full unit size (29 Dec 2026).
  When the line size or the shared shape changes, a glass with an own shape of the same size changes with it, its holes and cutouts
  stay where they were; an Edgework Set goes on it too. An own shape of another size (a step unit) stays as entered and Save asks:
  “Line 1 · Lite 1 keeps its own shape…”. An own shape larger than the line — the whole unit is charged by it and the form says
  “Largest glass 20″ × 90″”; smaller — by the line. Save also tells about a hole that ends up outside the glass after the size change
  (Dec 22, 2026). With a DXF or 2D sketch shape such a glass turns together with the shared shape (Orientation), all its works included; when the
  shared outline changes and the glass has works of its own, it stays as it was and Save says “the unit shape changed. Open it and check.”
  (29 Dec 2026).
  The work of an own shape is charged for that glass (Services, Proforma, Invoice): Services shows “Shape feature · Lite 1” under it.
  The same holes on the shared and the own shape are one row, the count added up. × removes the work from the own shape too
  (Dec 22, 2026).
- **The step in the sheet header and on the drawing** (Dec 16, 2026): a lite shows its size and the step, no smaller / larger. One step
  on every edge — `step 1 1/16 all sides` and one label `STEP 1 1/16` with `ALL SIDES` on a second line; different — edges with one value together
  (`step A,C 1 1/16 · B 1/2`), each STEP label at the middle of its edge.
- **On the shop drawing:** an arc radius is a short arrow (`R 74`), with the chord (`R 55 1/2 · chord 36`) when no other size gives it; a cut
  corner is its length and legs `9 7/16 (8 × 5)`; holes of one row each have their own line from the edge; a clamp on a notch edge is measured at the notch.
- **Cutting** is there to check the border: which sides and how much. A semicircle (a line and an arc) and a closed spline are shapes too.
- **Sizes and angles put on the sketch are on the shop drawing too**: a diagonal, a height between points, an angle. There they can be
  dragged and hidden (**hide**). An angle removed in the sketch leaves the sheet. A size put with the Size tool stays on the sheet even when
  it equals the overall size or a side: the sheet then hides its own equal number, and the **+** in its place brings it back (and
  remembers). A Size dimension stands on the sheet where it stands in the window: the line at the same offset, the number moved
  along it the same way; if there it would cover another number or line, the sheet places it itself. A slanted side is an
  edge-to-edge dimension on the sheet, as in the window. **Delete** on a size (under the mouse or in its edit box) removes it.
- A rectangle on the drawing has the width at the top and bottom and the height left and right (in mm and for a 2D sketch too).
- **A side between radii — to the corner** (16 Dec 2026): on the drawing, as in the 2D sketch window and as the shop
  measures, from the point where the straight sides would meet without the radius; a thin dashed line leads to it. An L
  60 × 60 with R2 and R3: 40 · 44 · 20 · 16, not 38 · 39 · 15 · 14. Click the number — the menu has **corner** (to the corner)
  and **straight** (the straight part only); each side keeps its own choice. The same for a DXF.
- A hinge or clamp on a slanted segment has **Measure**: along the edge, ↔ or ↕ (an arc — along).
- **Orientation** (a shape from 2D sketch or DXF): **As drawn** — as it was drawn, **Auto · smallest** — an edge down on X so that
  the cut is smaller (it turns only if the cut gets at least 2 % smaller, 5 % for an edge almost on the axis, up to 2°; holes do not matter; a new shape starts on Auto; with Point to point the cut side across a notch can go down on X too), **Pick edge** — click the edge on
  the drawing. The chosen mode is filled. The glass turns as a whole: holes and marks on the edges stay where they are on the glass.
  Save in 2D sketch does not re-lay the shape: **Pick edge** keeps the same edge after a radius or a corner cut elsewhere; if the edge
  is deleted, the ERP goes to Auto and says so. With Stamp, Sandblast or Mirror the shape stays as it lay (22 Dec 2026).
  If you change NOTCH and Auto wants to turn a shape with a hole row, pair or triple or with a reference chosen by hand, the ERP
  asks first: after the turn they become single holes measured from the nearest edges. Cancel — the new cut, the shape stays.
- **Editing later.** Processing, allowances, clamps and hinges stay on their lines even after a corner cut or a notch is added. A
  deleted line takes its marks away, and the system says how many.
- Switching another shape type to 2D sketch clears its processing, holes and hardware (it asks first).

## Shape from DXF: drawing and stamp

- **An extra line in the file.** One more line starts at a corner of the outline (construction, a diagonal) — the file is not loaded
  and the ERP names the place: “DXF has an extra line at a corner near X 36″, Y 76″”. Delete it in the drawing and load the file
  again: otherwise another glass could come out (22 Dec 2026). A line that does not touch the outline is skipped with a note, as before.
- **The cutting table cuts only the outer hull** — for every shape (2D sketch, DXF, Custom Shape, Smart shape; owner,
  10 Dec 2026: “no inner cuts on the cutting table — it can ruin the glass”). Only cut lines go to the table, no recess
  outlines and no dotted lines; inner corners and recesses are made after edgework (CNC, waterjet), the Cutting Shape says
  “fabricated after edgework”. The batch, the Maver and Disai files and a second lite with an inset are cut exactly as the
  Cutting Shape shows (14 Dec 2026). Glass from 10 mm with no edgework of its own gets the base polish, 1/8″ per side at 10 mm and 3/16″ at
  12 mm: it shows in Cutting allowance, in Cut size, in the Cutting DXF file and on the sheet (29 Dec 2026). DXF hole marks on the table stay as they were. The Production Drawing and Finished DXF show
  the shape as it is.
- **One cutting rule for every shape** — Smart, Custom, 2D sketch, DXF (owner, 14 Dec 2026):
  - **a notch in a corner** (an L glass, Top Right Notch, steps, a T) — a choice of the shape, the two **NOTCH** icons on the Cutting
    Shape, at the right end of the size strip under the drawing, for every shape (only for a shape with such a
    notch; 18 Dec 2026). **Rectangle** — the two sides run to the corner
    where they meet, the default of Smart, Custom and the presets; **Point to point** — a straight line from corner to corner,
    the default of a new DXF and 2D sketch. The notch is made later either way, the table never cuts into the glass.
    The slanted cut side gets a Safety Border: an
    L of 37 × 71 in 6 mm is billed as 38 × 71, with Rectangle — 37 × 71. On slanted shapes Point to point removes the extra top:
    a Z of 59 1/2 × 26 13/16 is cut 59 1/2 × 26 13/16 instead of 39 15/16;
  - **a recess in one side** (U, V) — the side is cut straight across it;
  - any other inward part (an arrow) — a straight line from tip to tip.
  With Rectangle a sloped top runs on to the corner: the cut can be taller than the glass.
- **A notch larger than the rest of the side** is allowed in Smart (37 × 71 with a 20 × 51 notch: A 71, B 37, C 20, E 51, F 20).
  Top notches that run into each other — “the corner notches overlap”. In Smart the notch has its own work (Hand notch / CNC
  notch); for Custom, 2D sketch and DXF the **Found in the drawing** box offers it (below).
- **DXF files from ERP are lines and arcs** (Finished DXF with and without cutouts, Cutting DXF, the check file, a lite DXF):
  a radius is one ARC, with points only at its start and end where it meets the lines; a circle is one CIRCLE, as in Smart
  glass files (owner, 10 Dec 2026). Hardware cutouts and window corner radii keep their exact numbers (R 3/16, R 3/8,
  R 3 5/32…). An ellipse and a spline stay points, as before — they have no radius; so does an outline that cannot be
  folded honestly (a point more than 1/2048″ off). The file origin is the lower-left corner of the shape. Your own cutout
  (2D) placed before 10 Dec stays points until the model is saved again (✎ Draw in 2D → Save).
- The drawing in the shape window has no “PRODUCTION DRAWING” header and no Perimeter / Thickness — they are already in the
  window title and in the strip under the drawing; the print is as before. The 50 / 60 overall size and Muntin numbers
  cannot be dragged off the sheet.
- The **Production Drawing** of a DXF shape is the same drawing as for a regular shape: the length of every edge of
  the file, overall size and where the apex sits — both parts, left and right of it. Edge processing is
  labelled inside the contour; a click on an edge selects it in Edge processing. **Print / PDF** prints this drawing.
- A DXF shape takes the glass thickness only from the line's **Makeup**, like Smart and the other shapes (owner, 16 Dec 2026). It
  has no thickness field of its own in Edge processing. Until the line has glass, polish, bevel and mitering give no cut — the
  message asks to pick the glass in the Makeup.
- The **mm** button (next to the tabs) works for DXF too: sizes in mm, inches in grey, angles.
- The **stamp** is text only, no frame, on screen and on paper. Drag it with the mouse right on the drawing (DXF and regular shapes); on
  release the place is written to 1/16″, outside the glass the stamp is not dropped. A new stamp sits at the lower
  right corner so that the whole text is on the glass.

## Slopes and outs on the shape drawing

- A side is out by 1/16″, 1/8″, 1/4″ — the slope **shows** on the drawing (screen, Print / PDF, Work Order, station):
  it is drawn larger than it is, the dashed line is true level or plumb. This works for every shape: Custom, Smart-Shape,
  Raked, DXF, 2D sketch, the smaller lite of a unit. Straight sides and big slopes (Raked 48 × 72 / 36) stay to scale, as before.
- The dashed plumb or level line is always **outside** the glass, in inches and in mm. The **out** (1/8, 1/4) is at the
  end of the slope, at the corner, between the dashed line and the glass, the same for every shape (Smart too, 14 Dec 2026):
  each slope is drawn wide enough for its own number, and two slopes in a row each get their own gap. When it does not fit (a side
  shorter than the number, a narrow notch), the number stands right behind the dashed line. Drag the number wherever it suits you.
- The **size** of such a side is straight, from point to point: 32 7/16, the way a tape measures it.
- **Mm:** the main size is straight too; the length **along the slope** is in brackets next to the edge: (1219.22) for a
  straight 1219.20. The same hundredths are not written twice. The number can be moved and removed (**hide**) like any other.
- Numbers do not sit on lines; a hinge or clamp label is centred on it, inside the glass, and the offset to its centre is
  on the sheet (DXF too). A size or label you moved by hand stays where you put it.
- A number that reads as another number upside down (6 and 9, 16 and 91, 18 and 81) stands **upright** on a vertical
  dimension, so a cut-out's 9 is not read as 6; the 2D sketch window does the same. Along a slanted side the number follows
  the side; other numbers stay turned as before.
- **Turn any label** (a number, an edge operation, hardware): click it → **↻** in the panel next to A− A+ Hide Reset — 90° per
  press, the fourth press brings it back, **Reset** restores it. Hinge and clamp dimensions have **↻** next to − + hide. The turn
  is kept with the shape and prints the same. A dimension line does not turn — it measures its own direction; move it as before.
- Holes, hinges, clamps, cutouts, frit and the stamp sit on the drawn edge; their numbers are true. Cutting, area,
  price and machine files do not depend on the picture.
- Drag a hole's **Ø** label with the mouse — one thin leader goes straight from the hole edge to the label; while the
  label is in its own place, a short tail from the hole stays, as before.
- **A hole** (11 Dec 2026) is drawn at its true size (a tiny one no smaller than a dot); the dimensions from the edges run
  to its **center**, marked with “+”; for a pair or a triple the C-C runs center to center.
- **The apex and sloped sides** (14 Dec 2026, the same for every shape): a house shape, a triangle and any apex show both parts —
  25 | 25, or 20 | 30 when it is off centre, so you see at once whether it is in the middle; an apex on the side is measured by
  height. The length of a sloped side is a dimension with arrows from end to end; with hinges or clamps on it, it stands beyond
  their dimensions.
- **The drawing look** (11 Dec 2026, ERP's own style): edges use a dark palette (A dark blue, B bronze, C aubergine, D
  dark green, then E–L), neighbour edges stay distinct for colour-vision deficiencies too; edges are thicker. Fabrication
  dimensions are graphite. Every dimension has the same solid arrowhead (14 Dec 2026). The same for every shape: rectangle, Smart,
  Raked, triangle, Custom, 2D and DXF. In the dark theme the drawing stays a light sheet, like paper. Print is as before
  (colours from Drawing).
- **On the drawing: Name | Sizes** — in the template of a hinge, clamp or patch (11 Dec 2026). Name (the default) shows
  the model name on the drawing; **Sizes** shows the cutout sizes: width along the edge, depth, the **R** of its arcs (for
  an own 2D cutout — read from the outline itself), **Ø** for a hole; for a patch — width, depth and Ø, for a clamp slot —
  the end Ø. The sizes drag and hide (Hide) like the others. An own cutout's template picture shows its arc R too.
- **Hide on a hole offset or its Ø label** (owner, 16 Dec 2026) hides it whole: the number, the dimension line, the witness
  line from an extended edge and the label leader — on screen and in print. The hole itself never hides: its mark, drilling,
  ROUTE, DXF and price stay.
- **Muntin sizes** (clear sizes, gap, the ladder) move like the other drawing dimensions (owner, 9 Dec 2026): **by the
  line** — the whole size moves across itself, leaders go back to its old place; **by the number** — along its line or
  straight away from it, one axis at a time, with a leader; never diagonally. The line and the number stay on the sheet.
  Click the number — **A− A+ ↻ Hide Reset**, the line — **Hide Reset**. An edge size (50, 60) in inches moves by its line
  the same way; its line menu also has **Chain − / Chain +**. On a big grid the sheet is wider: the ladder stays off the
  header and the overall sizes stay on the sheet. Muntin size arrows are always drawn, with or without a stamp. The drawing
  header shows only the title; the area is Net area under the drawing. Numbers have no “″”; on a mm sheet they are in mm, and the mm sheet keeps its own label places. Cell heights stand
  inside the right column; when inside the numbers would overlap (a narrow grid), the height column goes outside on the
  **left** — the ladder is on the right — and the overall size moves out. Sealant and spacer are a black
  band along the whole edge, on an arc, on a slanted side and around a notch too (23 Dec 2026). The default is 7/16″: 3/16″ of
  silicone or polysulphide + 1/4″ spacer height (the spacer width, 17/32 and so on, is the unit thickness and does not change the band); for another band use **Gap X** and **Gap Y** in Muntin bar → Gaps, the bars
  start from it; no dashed line. Muntin numbers follow the sheet units (⚙ → Show in). **Step unit** (an inset in Lites of the unit): the band, the bars, the clear sizes and the bar feet start
  from the edge of the smaller glass of that cavity; the dashed line of the smaller glass stays only where there is no band. A smaller
  glass with its own shape instead of an inset has no known place on the larger one — the bars follow the shared shape. Muntin numbers keep clear of the sizes of holes, cutouts and hardware.
  A size line is easy to grab (G2, 17 Dec 2026): the grab band is wide, and the line nearest the pointer is highlighted
  and taken. The height column can be moved inside the glass: its extension lines run from the edge to where the line
  is now and do not stick out past the glass (G3).
- **Slanted sizes** (16.12.2026, B1): the length of a slanted side (the line with arrows from end to end) and a 2D sketch
  **Size** between two points (a diagonal) can also be dragged **by the line** — only across itself, the number and the
  leaders go with it. That line's menu has **− +** (closer to the shape / further, 8-point step) and **Hide Reset**. The
  place is kept in the revision.
- **Radius leader** (16.12.2026, B2): on a 2D sketch / DXF sheet the R label of an arc stands on the straight line from the
  arc centre through the middle of the arc, and its leader runs along that line to the arc. The leader does not cross dimension
  lines; only when that line is taken does the label move aside.
- **Angle number** (16.12.2026, B3): inside the angle when there is room; when the inside is taken (for example by hole
  dimensions), right next to the corner outside it, with a short leader to the arc. It can be dragged like any label.
- **Clamp** (16 Dec 2026, B4): the symbol sits on the glass, flush against its edge, not across it. The position
  dimension still goes to the point on the edge; the edge length and labels keep clear of the symbol.
- **Hole Ø label and C-C** (16 Dec 2026, B5): the Ø label keeps clear of the numbers of every hole dimension and, with no
  room nearby, moves out on a leader. A C-C number that sat on an offset number moves to the other side of its line or
  nearer its end; a C-C moved by hand stays where it is.
- **Holes of one diameter carry one Ø label** (16 Dec 2026, D3): "5 × Ø 1/2" as one line near the glass
  centre, like the STEP label; if lines or holes take the centre, at the nearest free spot. Another diameter with two or
  more holes gets a letter A (B…) at each hole and "A: 2 × Ø 5/8" under the first line; a single hole keeps "Ø 3/4".
  Gear → Hole Ø labels → Each hole labels each one, as before.
- **Hole Row** (16 Dec 2026, A5): the hole type **Hole Row** — how many holes (2–24), the direction and the step. The
  sheet shows one dimension “steps × step” from the first centre to the last and the label “6 × Ø 1/2”; the service is
  counted per hole, as for a pair and a triple. A Triple shows a hint: holes in a straight line — Hole Row.
- **A label menu and a size panel** are always on top of the sheet and never on the number itself: for a vertical label
  (left and right edge processing) — under its lower end, for a size above its line — above the number.
- **The menu stays put** (11 Dec 2026): while the same label is selected, after **−**, **+**, **A+**, **↻**, **Hide** the
  same button is under the mouse — a second click lands where the first did; **Show** takes the place of **Hide**. The
  **Hidden** strip above the drawing does not move it. A number follows one axis for the whole drag, without jumps; at the
  sheet edge a line or a number stops at once — release it and it stays right there.
- **The Hidden strip** (16 Dec 2026, B6): hover a **Show …** button and the circle of that hidden size lights up on the
  drawing; **Show all** brings every hidden one back at once. **Per-edge exceptions** for a DXF: the processing buttons
  wrap and the **Allowance** column is visible without zooming the window out (E1).
- **Fabrication sizes** (hole, hinge, clamp, patch, window, Stamp, Sandblast) work like the other drawing sizes: **by the
  line** — the whole size moves across itself (it catches next to the line, the cursor is a cross), **by the number** —
  along its line or straight away from it. **Click the
  number** — a box with that number opens right on the drawing, the cursor already in it: type **8** — the item moves to
  8 at once; **Enter**, **Tab** or a click outside the menu closes it and 8 stays; **Esc** puts back the number the box
  opened with and closes (the card does not open). While the number is unfinished (“8 1/”) or does not fit the glass,
  the box is red and the item stays; Enter says why it does not fit. The same menu has **− +** (line closer / further) and **A− A+ ↻ Hide Reset**; after them the cursor is back in
  the box. The same goes for a radius **R**, a hole **Ø** and **CUTOUT 10 × 10** — “width x height”, the window center
  stays. The window label never sits under its own size: when the size from the window center goes up, the label is
  under the window.
- **A new Fabrication item** comes first in the list (newest on top), its card open, the cursor in its main number
  (Distance; for a hole the first coordinate); the position fields come before the template. The left panel keeps its
  scroll after an edit.
- **Muntin** bars are always plumb and level, 90°; a clear size stands in its own cell, turned when the cell is narrow.
  **Layout**: Grid — the usual grid (Vertical, Horizontal); **Prairie** — a frame along the edge with one number,
  **From edge**: from the glass edge to the middle of the bar on all four sides. When the glass size changes, the frame
  keeps that distance. A Prairie priced by sections is 9 sections. A number too big for the glass — a red line
  "From edge does not fit this glass", and no bars on the drawing; Save asks, and with bar feet the
  line has no rate until it is fixed (14 Dec 2026). **Profile / colour** — the profiles of Data → IGU parts →
  Muntin bars. **Price** (12 Dec 2026): the quantity follows **Count by** of the Muntin work in Works (sections, bar feet,
  bars or a unit; the order line reads “Muntin sections”, “Muntin bar length”, “Muntin bars” or “Muntin”); the rate is the
  customer price list, else the profile's own price, else the Works price; the form shows the same rate as the order line.
  A switched-off profile of an old order stays in its list. The work order shows width and colour:
  `Muntin · 5/8″ Black` (14 Dec 2026). **A shape from a DXF** works like any other (23 Dec 2026): load the file, Fabrication →
  Muntin bar → “+” — the bars are on the drawing along the contour of the file, in the bill and in the weight. Bars drawn in the
  customer file itself are not recognised: customers describe them in words. Lines are skipped; a bar drawn as a strip comes up
  in Found as a Cutout — clear its tick and add the Muntin yourself.
- **Angles** are your choice: move the mouse over the drawing and **∠** appears at the corners (hint: degrees); click —
  the angle stays on the drawing and in print (a square mark for a right angle). To remove it click the angle →
  **hide**. In mm — the same (from 8 Dec 2026; before, mm angles were always on).

## Hinges and clamps on a slanted edge

- On a slope (Raked, Triangle, Parallelogram, Custom Shape) **Distance to center** runs **along the edge** from its
  corner. On the drawing and in print the arrow follows the same edge: measure that number with a tape on the edge.
- A slope that adds less than 1/32″ over the edge length (such as 1/8″ over 72″) keeps a straight arrow: the number
  is the same.
- **Straight works too:** click the dimension number on the drawing — next to − + Hide the menu has **edge** (along the
  edge), **↔** (horizontal) and **↕** (vertical). The card's **Measure** list does the same. Each clamp and hinge keeps
  its own choice, in print as well. **Distance to center** is typed the chosen way; the choice does not move hardware.
- Where to measure from is **Reference** on the card: one end of the edge, the other, or **Center** — exactly in the
  middle of the edge (the cutout side), the size measured from its start (from the bottom on the left and right edges).
  The same for an own 2D model.
- **A radius on an inside corner** (Radius corner, Dec 16, 2026): set like on an outside corner (a notch, an L) — the same arc
  on the drawing and in the DXF. A radius more than half of a neighbour edge is a warning, not an error. A radius the shape
  cannot be built with is not taken on any corner: the field keeps the old number, and a message gives the largest radius for that corner.
- **A corner with a radius** (Radius corner): hinges and clamps are measured from the glass corner without the radius —
  from the very bottom (top, side); the radius does not move them. On the drawing the neighbour edge is carried to that
  corner and on to the size with a thin dashed line. A hinge placed on the radius itself (closer to the corner than the
  radius ends) — the card says **On the corner radius**.
- **The reference stays as typed** (11 Dec 2026): for a window (Internal cutout), a hole, a Stamp and a Sandblast the
  reference side is the one the number was typed from (“20 from the bottom” stays 20 from the bottom, not “16 from the
  top”), and it is kept when the glass size changes — for every shape, Custom and 2D sketch included (29 Dec 2026). Besides Left / Right and Bottom / Top there is **Center** — the item
  exactly in the middle of the glass (for a hole pair or triple, the middle of the group; for hardware, the middle of the
  edge or the cutout side). The size is the usual one: from the left edge, and by height from the bottom. When the glass,
  the window or the edge changes, the item is centered again. Type another number and the reference becomes Left /
  Bottom with that number. A Center from versions 5.388–5.389 (a number from the middle) on opening the shape: if it sat
  exactly in the middle it stays Center, otherwise it becomes Left / Bottom in the same place.
- **Pick** at the Horizontal / Vertical reference of a hole — tap an edge or a corner of the glass: the size goes from it, the
  hole does not move. Editing the 2D sketch, the points of a Custom shape or a Smart corner keeps the reference on its own edge or corner. If that
  edge or corner is removed, the size goes from Left / Bottom, the hole stays, and the ERP says how many holes it was.
- **From a slanted edge** (16 Dec 2026): a hole, a window, a Stamp and a Sandblast are measured **from the edge — square
  to it**, the way it is marked with a tape: on a parallelogram lying down, Left from the left slanted edge is 7 1/4,
  16 1/2, 24 7/8… Click the number — the menu has **edge** (from the edge), **↔** (horizontally) and **↕** (vertically),
  as for hinges on a slant; each size keeps its own choice, and it shows on the print. The number is typed the chosen
  way, and the other number does not change; when the glass changes, the item keeps both numbers. A straight edge has no
  choice — all three give the same number there.
- **Left / Right on glass with a vertical edge** (16 Dec 2026): if the glass has a vertical edge on that side, Left / Right
  is measured from it even when the item is above or below its end; the edge is carried on the drawing with a thin line.
- **Holes in the Finished DXF** — in the **With cutouts** file: inside the glass as a circle on the HOLES layer, across
  an edge, a window or a cutout as part of the outline. The No / With cutouts choice also appears when the glass has
  holes only. A hole outside the glass or inside a window is not written; if it touches the glass, that part is; ERP says
  which. Overlapping holes are one outline, two in the same place are one circle, with an “overlap” warning (14 Dec 2026).
- **A radius removed or moved** (Radius corner): its edge processing, allowance, Safety border and Clean cut go with it,
  the shape stays valid. A radius on a corner that no longer exists (a Smart corner block, a Custom vertex removed) is
  ignored with a warning, not an error. A new radius after **AR · All around** gets the same processing. In Edge
  processing the arc is named **R · BR** (its corner), not a side letter.
- A DXF shape: after **+ Clamp**, **+ Hinge**, **+ Patch** click on the line itself or next to it.

## Hardware cutout library (9 Dec 2026)

- **+ Hinge**, **+ Clamp**, **+ Patch** open the library of that kind: **Find**, the maker, **+ New**, **✎ Edit**,
  **⧉ Copy**, × — all one height; models by series, each with its cutout picture (simplified — length and depth); “—” is
  a model with no numbers (a mark, as before). Click a model to select it, then click the edge — the mark gets the cutout.
- **✎ Edit** and **⧉ Copy** work on the selected model and are grey with nothing selected. Edit is the same window as
  New: fix the model right here, without Master Data (say, SCU4 with no drawing — pick the type and enter the numbers);
  Save changes the model for new marks, marks already on glass keep their own copy — orders do not change. Copy makes a
  new model with the same numbers.
- The cutout is drawn on the Production Drawing and on the print; **the Cutting Shape and the machine file do not
  change**. A corner cutout (Corner notch, the PH20 patch) sits in the nearer corner of its edge.
- The mark's card has a **Template**: the picture with dimensions, as on the maker's sheet, and the numbers. Hinge
  numbers are Depth, Length, Hole Ø, Edge to hole centre, Hole centres; notch corners are Square / Radius / Holes. The
  field with the cursor is highlighted on the picture. A change is **for this order only**: the field turns yellow and
  shows the library number on hover; **↺** brings it back; **⧉ Save as new** saves the cutout as a new model; **Open ↗**
  opens the maker's page; **Print template** prints a template sheet when one is needed (nothing prints by itself): the
  top has type · model, order, line, edge and the distance to the centre, the rest of the sheet is the cutout with every
  dimension (no QR: long CRL links did not fit). A Corner notch with a Relief hole also shows Hole past lines. A number
  typed in the Template keeps the focus: click the next field right away.
- **A corner cutout** (Corner notch, PH20): right in the corner — no distance-to-centre dimension on the drawing, the
  template top says “Top · left corner”; Distance moves it along the edge from the corner (then the dimension is shown).
  In a corner that is not square (a rake) the cutout stays square to its own edge, and the drawing and the template top show
  the real length along the side edge, e.g. **side 3 1/16**.
- A cutout always goes **into the glass**: on the inner edge of a concave shape (an L glass, a recess), on the side of an
  inner cutout (a clamp, holes, your own cutout from the window) and on an arc — along the tangent at the mark. On a 2D
  sketch or DXF shape a model from the library is placed the same way as on a regular shape.
- **A hinge, clamp or patch goes on any straight edge** (Custom and Smart, 14 Dec 2026): the inner edge of an L, the second
  slope, a notched corner. Click the edge or pick it in the **Edge** list: `Edge C (right, 40″)` — the letter as in Edge
  processing, the way the edge faces, its length. Next to an inner corner the size runs from the outer end of the edge by
  default (**Reference** changes it). If the corner with this edge is removed, the mark moves to the outer edge of the same
  side and a yellow line says “its edge was removed”: pick the Edge again.
- A new model (+ New, ⧉ Copy): name, Maker (your own list), Link, cutout type and numbers. A name this kind already
  has cannot be saved — the field turns red and Add is off.
- **Your own cutout** — type **Own drawing (2D)** → **✎ Draw in 2D**: the same 2D sketch as for a shape. Draw the cutout
  outline: the left side of the drawing lies on the glass edge, the bottom is where “along the edge” starts; Save brings
  you back to the model window with the picture. The outline must lie on the edge with at least one side (“a negative of
  the glass”). A hole — Hole Ø, Hole along (from the bottom of the outline), Hole in
  (from the edge); an empty Hole Ø means no hole; the fields can be filled one by one. On a placed mark's card (11 Dec
  2026) there are **only the sizes from its 2D drawing**: the lengths, widths / heights, corner R and chamfers and the
  angles set in 2D (“Width ↔”, “Side 2 · length”, “Corner 2 · R”). An edit rebuilds the cutout the same way 2D does:
  width 8 1/2 → 9 — the far side moves out, the roundings stay. A yellow field is changed for this mark only (hover — the
  model's number); ↺ puts it back, ⧉ Save as new makes a new model. Hole fields appear only when the model has a hole. A
  side nothing holds in place (drawn by eye) may shift after an edit, as in 2D itself: the picture shows it at once, ↺
  undoes it. The drawing is kept with the model: ✎ Draw in 2D opens it again. Phones
  have no such button.
- **Finished DXF**, when the glass has a hardware cutout, asks: **No cutouts** — as before, like the Cutting Shape
  (chosen at once); **With cutouts** — the glass outline already has the hinge, clamp and patch cutouts, their holes inside
  the glass are circles on the HOLES layer, the origin is the same (the files overlay), the name is
  `…_finished_cutouts.dxf`. An inner cutout together with the cutouts of marks on its sides is one loop on the CUTOUTS
  layer. A hole that touches a notch, the window or the edge becomes part of the outline, not a circle. If the outline
  cannot be built there is no file and ERP says why (“The cutouts could not be joined…”). The Cutting Shape and the
  machine file do not change.

## Hinges and clamps on a cutout edge

- Hardware (Hinge, Clamp, Patch and your own kinds) sits on an edge: the card's **Edge** lists the glass edges (Left,
  Right, Bottom, Top) and the sides of every internal cutout: "Cutout 20″ × 40″ · Left / Right / Bottom / Top".
- On a cutout side **Distance to center** runs from the cutout corner: on left and right — from the bottom corner
  (Reference Top — from the top one), on bottom and top — from the left corner (Right — from the right one).
- **Pick on drawing** — a click near a cutout edge places the item on it. Move or resize the cutout and the hardware
  moves with it. Delete the cutout and the hardware stays on the same side, now on the glass edge.
- On the drawing the dimension runs inside the opening from the cutout corner, the model label sits outside on the
  glass. The cutout corner radius is labelled "R 4".

## Clean cut — glass without edge processing

- An edge without processing gets the glass base edge: up to 8 mm Rough Arris, from 10 mm Flat Polish. A clean cut
  is its own mark, **Clean cut**, stronger than the base edge.
- In Edgework the **AR · Clean cut** button (was Clear AR) takes the primary finish off every edge and sets Clean
  cut; each edge reads "clean cut". **AR · Arris / Polish / CNC** or an edge's finish tick removes Clean cut. A new
  shape is as before, with the base edge.
- The same — × on arris or polish in the line Services window (below).
- Heat-treated glass (HS, Tempered) with Clean cut: the edge is processed before the furnace, so a yellow
  "Heat-treated · N edges without edgework" line in Edgework and a question on Save — **saving is allowed**.

## Mitering — any angle, one price

- Mitering is one work, **Mitering**, at one price for any angle (owner, 27 Nov 2026: “not a separate service but the
  same one for the same money”). Type the angle as a number in the edge window (shape Edgework, line Services, DXF) —
  to a tenth of a degree: 23.1, 37.5, 45. Side — Back or Front, as before.
- The invoice has one **Mitering** row: inches of all mitred edges together, the price from Data → Works → Mitering. The
  angle shows on the drawing, the sticker and the MITER station route (“23.1° Back Mitre”).
- The shop's limits are on the work card: **Angle from / Angle to** (10°–45° out of the box). An order with an angle
  outside them still saves: Save asks “Miter angle warning … Save this order anyway?”. Above 0° and below 90° is the
  shape's own rule.
- Until 27 Nov 2026 there were two works, Mitering 22.5° and Mitering 45° (one price); the database turns them into one
  by itself — prices from 45°.

## Order charges and codes (Order charges, Charge code)

- The **Order charges** window (the **Charges** button at the order total; “Service +” before 28 Nov 2026): ES, HST, your own % from Data → Setup,
  Card fee, Delivery, Skid deposit, your own amounts. Each has a tick, a rate or amount and a **Code** — what is charged
  on that charge in this order (Card fee has no code: nothing is charged on it). Codes and sets are a snapshot of Setup
  on the day the order was created.
- A code is a set of % charges: **Standard** — ES · HST · Card fee, **HST + card**, **Card only**, **No charges** and
  your own from Setup. A set that matches no code shows as **Custom**.
- A one-off service (**+ Add service**): the **Charge code** field — an order code (a Master Data work also has **As the
  work**) or **Custom…** — ES / HST / Card fee ticks for this service only. The tags beside it show what is charged,
  struck through — not charged. In the Services window such a service carries its code tag.
- **Adjustments** in the same window have a **Code** too: empty — as glass, an order code or **Custom…** (ticks under
  the code). So an adjustment or a one-off amount can go without ES, without tax or without any charges (28 Nov 2026).
- Prices and sizes may be typed with a comma: “12,50” = 12.50, “1,234.50” = 1234.50; in money “1,234” is one thousand two hundred
  thirty-four, in sizes “6,125” is six and one eighth. The same in every number field of ERP and when pasting from Excel. A price
  below zero cannot be typed; a discount goes to Adjustments, where a minus is fine (22 Dec 2026).
- A discount or a surcharge in a sent quote is an edit like any other: Save writes a new revision, Convert takes its total
  (22 Dec 2026).
- A work has its own code on its card (Data → Works → Charge code); the order records it at Save, like the price.
- Under the total — what each charge was taken on and what is charged nothing: “ES on … · HST on … · Card fee on … ·
  not charged: City permit 50.00”.
- The owner's example (27 Nov 2026): glass $1,000 (Standard), crane $200 (HST + card), permit $50 (Custom — nothing),
  delivery $150 (HST + card), Visa 2.34 % — ES 97.50 on 1,000.00, HST 188.18 on 1,447.50, Visa 38.27 on 1,635.68, total
  1,723.95.
- A stock item (Catalog item) is charged by the glass code.

## Surcharges window — order surcharges

The Surcharges button above the lines. Surcharges are Data → Works items with a rule (percent or minimum area).
Numbers in the window apply to this order only: Data → Works, price lists and other orders do not change. Empty —
the catalog number, 0 or the switch — not charged, Reset to Catalog — back to the catalog.

### Minimum area — each item and work has its own

Owner, 17 Nov 2026: what is set in the order wins over Master Data — 1 for the glass means 1 ft², not 4; every
service is billed on its own, not through another item.

- The **Minimum area** table at the top of the window: the makeups of this order and under each its glass (both plies
  for laminated), interlayer, spacer, frit, spandrel and the Works billed per ft² from this makeup's lines. **Card** —
  the item's or work's own minimum, **This order** — a number for this order only: empty — the card, 0 — by the real
  area. **Lines** — how many lines of the makeup are under that minimum.
- Each is billed on its own: glass 4, spandrel 3 — a 2.4 ft² piece pays the glass for 4 ft² and the spandrel for 3.
  Works billed per inch or per piece (Rough Arris etc.) are not affected.
- The area is commercial: sides up to an inch, up to a tenth of ft² (as Spiel). Spiel invoice of 17 Nov 2026, 6 mm
  tempered spandrel, 19 3/4 × 16 5/8 → 20 × 17 = 2.4 ft²: glass 4 × 7.65 = 30.60, Backpainting 4 × 2.95 = 11.80.
- There is no overall minimum any more. An order saved earlier keeps its snapshot: it shows the old Minimum area row
  with “▸ By makeup” instead of the table — the numbers are those of its Save.
- Changes go to the order log (Activity log): “Minimum area · 3CL · 6CLEAR: — → 1 ft²”.
- Released with a balance ("… anyway" in the balance window) — a **Released with balance due** line in the Activity
  log: amount, button, who pressed ([finance.en.md](finance.en.md), "Release with a balance due").

## Line Services / Processing window

The services button in a line. Line work: from the drawing (holes, hinges and other hardware, radius corners,
cutouts, notches, sandblasting), edgework, from the makeup (frit, spandrel, Heat Soak) and added by hand
(+ Add service).
The button itself shows short work codes with quantities (POLI×216, LAMPOL, NOTCH, HOLE, MUNTIN): the code comes from
the kind of work, so a rename in Data or a thickness in the label (“Flat Polish · 6 mm”) does not change it. Data works
without a code of their own show the first letters of their name (15 Dec 2026).

Each row has two light icons on the right (owner, 8 Nov 2026, variant E2):

- **↺** — Use order / catalog rate: drop the line rate, back to the order or catalog rate. Grey until the line
  rate is changed.
- **×** — remove the work. For work from the drawing — Remove from drawing: the work leaves the price and the
  drawing of **this line** (all its elements, e.g. all 4 holes of that size). If the drawing is shared with other
  lines or comes from the library, the line gets its own copy; other lines do not change. For work added by hand —
  just remove it.
- × on edgework (Rough Arris, Flat Polish, Mitering…) means **no work at all**: it is taken off the line's edges;
  removed arris or polish becomes **Clean cut** (no edge processing, no charge row, the edge station does not see the
  glass, nothing on the drawing and sticker). Mitre and bevel are simply removed. Makeup work has no ×: frit and
  spandrel are in the makeup.
- Red only on hover over ×. A line already in production (glass scanned) cannot be edited.

## Where the product is now — Production window

Owner, 8 Nov 2026: a customer calls the front desk, gives the PO and asks where the product is.

- Find the order by PO: ▾ on the PO column → the number. Tick the order and press the **factory** icon in the header
  next to ✂ (Cut preview) — or right-click the order → **Production**.
- The window shows the order lines (number, mark, size, units) and under each the glass of the unit (glass code and Lite,
  the glass's own size, how many; in a step unit a size different from the line is highlighted); columns are the route stations. The cell is the same as in Production → In production: a **number** — glass
  waiting at this station now, under it the **dolly or skid** and how many are on it (click — the carrier window: what
  is on it in order, where it stands); **✓** — all passed; **·** — not there yet. The order line is the total of its
  glass.
- An order not in the shop yet (not batched) shows "Not in production yet" and the order status.

## The Gmail email in the order

Orders arrive by email. The order keeps a link to the conversation, so the original opens in one click.

- Next to the **Customer** field, beside the Contact icon, there is an **envelope**; the number on it is how many
  conversations are linked. Click it: a row of emails opens under the header (the contact row closes).
- **Link an email**: open the email in Gmail, copy the address from the browser bar, paste it into **Paste Gmail
  link**, click **Link** or press Enter. The link is written at once, no Save needed. The address of the mail list
  (Inbox with no email open) will not do — the program says "Open the email in Gmail and copy its address."
- A click on the subject opens the conversation in Gmail in a new tab. **Find in Gmail** searches by sender and
  subject — useful when you are signed in to another mailbox.
- **×** removes the link. The email in Gmail is not touched.
- One conversation is one row, however many replies it has. The program never links emails by itself.
- A closed or cancelled order shows its emails right away, as a strip above the header.
- In the **Sales** list the envelope sits in the **PO** cell, right of the number: a click opens the latest
  conversation of the order. Right-click an order → **Open email**. In ⚙ Columns you can turn on the **Email**
  column — the email subject; its filter "Is empty" shows orders without an email.
- **Copy** does not copy the emails. A new quote revision and **Convert** to an order carry them over.
- **Activity log**: "Email linked", "Email removed"; the **Emails** filter shows only emails: the conversation emails,
  templates and documents from the Gmail panel ([gmail.en.md](gmail.en.md)).

## A link to an order

The ERP address ending with `#order=` and a number opens that order or quote right away, for example
`https://marketing-farm.agency/dist/GLASS_ERP.html#order=76012`. You can put such a link into an email to a colleague
or into a note. If you are not signed in yet, the order opens after sign-in. The Sales tick is required. If there is
no such number, the program says "Order 76012 was not found."

## Cancel order and Delete — Finance only

Owner, 13.11.2026: only people with Finance cancel orders; without it — only On Hold, no delete and no cancel.

- **Cancel order** (right click on an order) and **Delete** (above the table and in the right-click menu) work only
  for a user with the **Finance** box ticked in Users. Others get "Ask Finance to cancel or delete this order." and
  the order stays as it was.
- Without Finance there is **On Hold** / **Release** — put the order on hold and ask Finance to cancel it.
- **Cancel order when glass is already made** (owner, 29 Dec 2026): the customer pays for the work done, by the same rule as Cancel units
  below. The window shows how many units are cut, tempered and assembled and for how much, and asks where the glass goes: **Scrap**, **Customer
  takes** or **To stock** (not tempered glass). Below — what the customer pays with tax, what is paid and what goes back to the deposit. You can
  type your own amount: our mistake — **0**. With a charge the order is Closed, with $0 — Cancelled.
  - **Keep** — order adjustments (Rush) stay while ticked; untick to remove. Delivery and Skid Deposit are already unticked.
  - Paid more than was made — the rest goes to the customer deposit at once.
  - Nothing is cut — a short window, the order is Cancelled, all payments go to the deposit.
  - Several orders ticked and some have cut glass — cancel those one by one.
- **Delete when the invoice is already in QuickBooks**: the order is deleted and the next QuickBooks file carries a Void row for that invoice, so
  the accountant removes it there.
- **Cancel units** is an action inside the order and does not need Finance (owner, 14.11.2026).
  No more units than are left can be cancelled: ordered − cancelled − already on packing slips; Recut glass adds no units. The
  charge follows the prices of this order: not cut — $0; cut — the glass and the work done (a ft² price by hand is used as it is;
  tempering not done is not paid; “temper required” glass such as 6Q272 — the full price even before the furnace); after the furnace — the lite price; assembled — the unit price. A unit price by hand scales the
  charge in the same proportion. The amount is a suggestion: set your own in the cancel window or later in **Cancelled … Charge $**
  under the order line, even when the order is already Closed (not in the archive). An empty field brings the calculation back.
  The Sales section is needed (22 Dec 2026).
- A **quote** and a **draft** are not orders: no glass, no money. Sales deletes them as before.
- The command checks the rule, not only the screen: an order cannot be cancelled or deleted without Finance from
  Optimization, Shipping or a second tab either.
