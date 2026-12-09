# Benchmark: school and college ERPs

Compared against the publicly listed modules of widely used products (from their marketing material as we know it; feature lists change, so treat this as a guide, not a live audit):

- **Schools:** Fedena, Entab CampusCare, Teachmint, MyClassboard, PowerSchool
- **Colleges / universities:** Camu, Linways, MasterSoft, Creatrix Campus, Ellucian

✅ = in UnifiedTree before this round · 🆕 = added in this round · — = not offered by most competitors either

## School modules

| Module | Common in competitors | UnifiedTree |
|---|---|---|
| Admissions & enquiries | ✓ | ✅ (+ merit lists, seat allotment) |
| Attendance (manual / biometric / RFID) | ✓ | ✅ (+ RFID gate fill, offline) |
| Timetable & substitutions | ✓ | ✅ (AI solver, auto substitutes) |
| Fees, receipts, reminders | ✓ | ✅ (+ default risk, instalments, scholarships) |
| Exams, report cards, HPC | ✓ | ✅ (+ question papers, OMR, seating) |
| Transport with GPS | ✓ | ✅ |
| **Transfer / bonafide / character certificates with serials** | ✓ (Entab, Fedena) | 🆕 |
| **Year-end promotion & detention** | ✓ | 🆕 |
| **Homework diary with parent acknowledgement** | ✓ (Teachmint, MyClassboard) | 🆕 |
| **Health & infirmary records** | ✓ (MyClassboard, Entab) | 🆕 |
| **Discipline / incident log** | ✓ (Fedena) | 🆕 |
| **Front office: visitors & student gate passes** | ✓ (Entab, Fedena) | 🆕 (+ verified pick-up) |
| **School calendar & PTM slot booking** | ✓ | 🆕 |
| Safeguarding (POCSO), mood check-ins | rare | ✅ |
| Reading fluency (NIPUN / ASER) | rare | ✅ |
| Verifiable credentials, APAAR / ABC | rare | ✅ |

## College modules

| Module | Common in competitors | UnifiedTree |
|---|---|---|
| OBE / CO-PO attainment, NAAC / NBA / NIRF | ✓ (Camu, Linways) | ✅ |
| Placements, alumni | ✓ | ✅ (+ skills graph, job readiness) |
| PhD lifecycle | partial | ✅ (full, signed degree) |
| **Student feedback on courses & faculty (anonymous)** | ✓ (Linways, Camu) | 🆕 |
| **Mentor–mentee system** | ✓ (NAAC criterion 2/5) | 🆕 |
| **Choice-based elective registration with seat limits** | ✓ (CBCS) | 🆕 |
| **Hall tickets with eligibility (attendance, fees) & condonation** | ✓ (MasterSoft) | 🆕 |
| **Revaluation / re-totalling requests** | ✓ (MasterSoft) | 🆕 |
| **Grievance redressal & anti-ragging (UGC 2023)** | ✓ | 🆕 (schools too) |

## Interface

Competitor UIs are mostly form-and-table screens. This round adds a CRM-style briefing on every dashboard (KPI tiles with trend and change, "needs attention", "what to do first", a getting-started checklist), breadcrumbs, and a shared data table with search, sorting, filters and CSV export used across the new modules.

## India: top competitors (December 2026)

Sources: vendor pages, G2 / Capterra / SourceForge listings and comparison articles found in a web search. Most rankings online are written by vendors, so “●” means **advertised by the vendor**, “—” means **not found in public material** (it may still exist). UnifiedTree is marked against what this build actually does; “◐” means **simulated or partial**.

### Schools

| Capability | Teachmint | Entab CampusCare | MyClassboard | Fedena | UnifiedTree |
|---|---|---|---|---|---|
| Admissions & student records | ● | ● | ● (Admission Plus CRM) | ● | ● (+ merit lists, seat allotment) |
| Fees & online payment | ● | ● | ● (incl. post-dated cheques) | ● | ◐ test-mode payments, Tally/Xero/QuickBooks export |
| Full accounting & inventory / store | — | ● | ● (finance add-on) | ● | ● double-entry books from fees/payroll/store, bank reconciliation, purchasing with maker–checker (+ Tally/Xero export) |
| HR & payroll | ● | ● | ● | ● | ● (India TDS/PF/ESI, UAE gratuity) |
| Transport GPS, RFID / biometric | ● | ● | ● (RFID) | ● | ◐ simulated bus, RFID gates & kiosk |
| Exams, report cards, NEP holistic card | ● | ● (holistic assessment) | ● | ● | ● (+ question papers, phone OMR, seating) |
| LMS / live classes | ● (strong; connected-classroom hardware) | ● (CampusCare 10X) | — | ◐ | ● LMS, forums, xAPI; ◐ classroom with whiteboard, chat, hands & attendance (audio/video needs a media server) |
| Lesson planning | — | ● | — | — | ● weekly plans, HoD approval, topic-level syllabus coverage vs term |
| Infirmary / health | — | — | ● | — | ● (+ incidents) |
| ID cards | ● | — | — | — | ● (bulk Excel/ZIP, physical card orders, signed e-ID) |
| SMS / WhatsApp / email | ● | ● | ● | ● | ◐ delivery log simulated |
| Native mobile apps | ● | ● | ● | ● | ◐ installable app-style view (PWA) for students & parents, offline mode |
| On-premise option | — | ● | — | ● (open source) | — |
| Safeguarding (POCSO), wellbeing, safe pick-up | — | — | — | — | ● |
| APAAR / ABC / DigiLocker, verifiable certificates | — | — | — | — | ● (sandbox) |
| AI | ● | ● (“AI-driven insights”) | — (reviewers note an AI gap) | — | ● explainable risk, timetable solver, grading assistant, tutor |
| Published price (listings) | from ~$5/user/yr; X2 Pro tier ₹1.5L (G2) | per-module licence, by quote | by quote | Pro Plus $1,299/yr (G2) | — |

### Colleges & universities

| Capability | Camu | MasterSoft | Linways | Edumerge | UnifiedTree |
|---|---|---|---|---|---|
| OBE / CO–PO, NAAC / NBA reports | ● (“one-click”) | ● | ● (OBE focus) | ● | ● (+ NIRF, AISHE, IPEDS/HESA-style) |
| LMS | ● | — | — | — | ● |
| Exams: on-screen digital evaluation | — | ● (OSM, masking, bundles) | — | — | ● masked scripts, per-question marks, moderation, push to gradebook (+ phone OMR) |
| Affiliation of colleges (universities) | — | ● (application → renewal) | — | — | ● fee → scrutiny → inspection → committee → certificate, renewals tracked |
| Convocation & secure degrees | — | ● (security marks, online verification) | — | — | ● signed W3C degrees + public verifier |
| Hostel & transport | — | ● | weaker (per reviews) | — | ● |
| Mobile app | ● (iOS / Android) | — | — | — | ◐ PWA with app-style view |
| PhD lifecycle, placements, alumni | — | — | — | — | ● |
| Multi-campus / groups | — | ● (separate school / college / university suites) | — | ● (positioned for groups) | ● multi-tenant |
| Published price (listings) | by quote | ~₹5L+ (one comparison) | by quote | — | — |

### Primary & pre-primary (Phase 10)

Compared with Teachmint, Entab (CampusKids), MyClassboard and preschool apps (Kinderpedia, Schoolites, OpenEduCat), from public material.

| Capability | Big Indian ERPs | Preschool apps | UnifiedTree |
|---|---|---|---|
| Daily report (meals, nap, mood, toilet, highlight) | ◐ (Entab) | ● | ● with parent replies and read status |
| Class photos and portfolio | — | ● | ● per-child consent (share / class only / none), withdrawal removes tags |
| Development milestones & observations | ◐ | ● (Kinderpedia, KidsDay) | ● five NCF-FS domains by age band, Vidya Pravesh |
| Foundational numeracy (NIPUN) | — | — | ● ASER-style levels vs grade target, baseline vs latest |
| Learning outcomes per child | ◐ | — | ● tagged in lesson plans, tracked per child |
| Permission slips with e-consent | — | ◐ | ● fee goes to the fee account |
| Entry-age check & RTE lottery | ◐ | — | ● published seed, repeatable draw, waiting list |
| School meals & allergy alerts | — | ◐ | ● PM POSHAN monthly return |
| Medicines at school | — | ◐ | ● parent consent, nurse approval, dose log |
| Uniform & book shop | ◐ (Entab) | — | ● paid through fees, packed and collected |
| Day-care billing | — | ● | ● authorised pick-up, late fees, monthly invoices |

Still not built: live CCTV for parents (left out deliberately for child-safety reasons), and real push / WhatsApp notifications (production backend).

### Reading the gap

**Where the Indian leaders are clearly ahead** — they are production systems with years of deployments: native apps, live payment gateways and SMS/WhatsApp, GPS and biometric hardware, full accounting and inventory, implementation and support teams, and (MasterSoft) university-scale exam evaluation and college affiliation.

**Where UnifiedTree is ahead** — one platform from pre-primary to PhD across countries; verifiable credentials with APAAR / ABC / DigiLocker hooks; safeguarding, wellbeing and inclusion (POCSO, RPwD); explainable on-device AI; offline-first; public API and signed webhooks; accessibility; 9 languages with right-to-left support.

**What to build to compete head-on** (in order): a real backend and native apps; full accounting with inventory / store and bank reconciliation; lesson planning with syllabus-coverage tracking; on-screen digital evaluation and affiliation (only if targeting universities); live video classes; hardware integrations (GPS, biometric).

**Update (Phase 9):** accounting with store and bank reconciliation, lesson planning with coverage, on-screen marking, college affiliation, a virtual classroom and an app-style mobile view are now built on the mock backend. Still open: the real backend, store-published apps, a WebRTC media server for audio/video, live gateways and hardware.
