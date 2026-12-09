# ID cards — e-IDs, bulk generation and physical cards

## For teachers and the office: bulk e-ID generation

1. Open **ID cards → Generate e-IDs**.
2. Choose a source:
   - **Upload spreadsheet.** Download the **Template** (`.xlsx`), fill one row per learner and upload it. Optionally add a **ZIP of photos**.
   - **From class roster.** Pick sections. You can download the roster pre-filled, correct it, and upload it again.
3. Review the check. Each row shows one result:
   - **create**: new learner (administrators only).
   - **update**: existing learner matched by Admission No; the changed fields are listed.
   - **skip**: errors, explained in plain language.
4. Pick a **template** (Classic, Modern, Minimal, Kids or Campus). The preview shows a real row from your upload. Optionally set the validity date (the default is the end of the academic year) and a batch name.
5. **Generate.** Every card gets a card number, a Code-128 barcode of the admission number, and a QR code linked to a **digitally signed e-ID** (W3C Verifiable Credential). Anyone can check it at `/verify`.
6. **Print / save PDF.** A4 sheets at true card size (CR80, 85.6 × 54 mm): 9 portrait or 10 landscape cards per sheet, with cutting guides. Back sheets are mirrored for double-sided printers (flip on the long edge). Print at 100% / "Actual size".

### Spreadsheet columns

| Column | Required | Notes |
|---|---|---|
| Admission No | ✔ | Matches an existing learner, otherwise creates one |
| First Name | ✔ | |
| Last Name | | |
| Section | ✔ | Exactly as in Academics (e.g. `G3-A`, `BTCSE-S5`) |
| Date of Birth | for new learners | `YYYY-MM-DD`, `DD/MM/YYYY` or an Excel date cell |
| Gender | | `F`, `M` or `X` |
| Blood Group | | `A+ A- B+ B- AB+ AB- O+ O-` |
| Guardian Name, Guardian Phone | | Printed on the back for emergencies |
| Address | | |
| APAAR ID | | 12 digits (India) |
| Photo File | | File name inside the ZIP; default is the admission number with `/` replaced by `-` |

- **Headers:** common alternative headings are recognised ("Adm No", "Class", "DOB", "Parent Phone"…). CSV files (comma or semicolon) also work.
- **Photos:** JPG, PNG or WebP, up to 8 MB each. They are cropped to passport ratio (3:4) and compressed **in the browser** before upload. Files of about 15–30 KB print sharply at card size.

### Rules

- **Teachers** can generate cards only for sections they teach or are class teacher of. They can update details but cannot create learners.
- **Replacing a card:** generating a new card for a learner retires their previous card, and its e-ID is revoked, so an old or lost card's QR no longer verifies.
- **Lost cards:** students, parents and staff can **report a card lost**. Administrators can **reissue**, which creates a new card number and a new e-ID.

## Students and parents

The **Credential wallet** shows the active e-ID (tap to flip to the back). It can be shown on a phone at the gate, library or exam hall.

## Physical cards (paid add-on)

Administrators select cards, or a whole batch, and choose **Order printed cards**:

| Card | India (₹) | UAE (AED) | Elsewhere (USD) |
|---|---|---|---|
| PVC card, 0.76 mm, both sides | 45 | 6 | 1.50 |
| PVC + printed lanyard & holder | 70 | 9 | 2.40 |
| RFID 125 kHz (attendance kiosks, doors, library gates) | 120 | 15 | 4.00 |
| NFC smart card 13.56 MHz (MIFARE DESFire EV3, tap-to-verify) | 180 | 22 | 6.00 |

- **Discounts:** 10% off from 500 cards, 15% from 1,000.
- **Shipping:** free from 200 cards.
- **Tax:** GST 18% (India) or VAT 5% (UAE) is added.
- **Spares:** blank pre-printed spare cards can be added to an order.

**Order flow:** Placed → Paid (test-mode gateway in the demo) → Printing → Shipped (carrier + tracking number) → Delivered. Schools can cancel until printing starts; a paid order is refunded in full. The UnifiedTree operations team works the queue under **Platform → Card orders**.

The prices above are the demo price book in `src/lib/idcards.ts`. Change them there; quotes and server-side validation use the same table.

## Privacy

- **The card shows:** name, photo, class or department, admission/employee number, validity, and (on the back) blood group and emergency contact.
- **The signed e-ID behind the QR** holds only the minimum: name, programme/section, admission number, card number and validity. It never includes date of birth, address, phone or blood group.
- **Storage:** photos live in the institution's own tenant data. In this demo that is the browser's IndexedDB.
