# Group Photos: the album returns as a tab

Status: **approved 2026-12-17, being built.** TDR A88. This reverses the
2026-08-24 removal recorded in [trip-album.md](trip-album.md): the dormant
`trip_photos` table comes back as the store behind a group's **Photos** tab.
The mock (all screens, open questions, build outline) was reviewed with the
owner before these decisions.

## Decisions

- **One grid per group.** A Google-Photos-style grid of every picture the group
  holds: free group photos and bill photos (expense attachments and legacy
  receipts). Tap opens a full-screen zoom viewer with caption, the bills it is
  on, and Replace / Share / Delete.
- **A group photo can be on several bills** of the same group; the person
  chooses. Linking from the Photos tab and from the bill ("Choose from group
  photos") is the same link. Unlinking from a bill keeps the photo in the tab;
  deleting removes it everywhere. The link rule covers group photos
  (`trip_photos`) only: a bill photo stays on its own bill and cannot be linked
  to another one.
- **Bill photos appear in the tab too**, as a read-only second view of the same
  rows. The tab offers no caption, link, replace or delete on them.
- **Who:** for group photos, anyone in the group adds, links and unlinks; only
  the uploader or a group admin edits the caption, replaces or deletes. Bill
  photos keep their existing rules, unchanged by A88: they are replaced and
  removed from the bill, by the bill's parties, through the existing attachment
  RPCs.
- **Where:** trip, event, friends, other and Family (`home`) groups. **Not
  company groups** for now (they have Files).
- **What:** images and documents (PDF bills). No video in v1.
- **Tabs:** Photos gets its own pill; Map stays its own tab, separate from
  Timeline (changed after phone testing, 2026-12-17).
- **Storage stays per person.** Bytes count against the uploader
  (`waves_storage_reserve` / `waves_storage_record`). The **free cap goes from
  10 MB to 25 MB** (`app_config.free_storage_cap_bytes` = 26214400). Photos are
  re-encoded on the phone to about 1600 px on the long edge, WebP (JPEG
  fallback), around 200 KB, with EXIF stripped (`pickAlbumPhoto`,
  `ALBUM_MAX_EDGE`), so 25 MB holds roughly 120 photos per free person across
  all their groups.
- **Paid is no longer unlimited.** Paid accounts, and anything uploaded into a
  paid group, get a **500 MB** ceiling to stop misuse
  (`app_config.paid_storage_cap_mb` = 500; kept in MB because `app_config.value`
  is a 32-bit integer). Two tallies per uploader:
  bytes that count toward the free cap (the old rule: not a paid uploader, not
  a paid group) stay under 25 MB, and **every** byte the person stores stays
  under 500 MB. This applies to all buckets on the shared path, so it is a
  **behaviour change for existing paid users' receipts, attachments, proofs,
  covers and avatars** too. Nothing stored is removed; an account already over
  500 MB is refused only new uploads, and replacing a committed image is still
  recorded. The in-flight bound (8 pending uploads) now applies to paid
  uploaders as well. The storage meter (`waves_my_storage_usage`) shows a paid
  account every byte against 500 MB. Company evidence (`company-entry-images`)
  keeps its own per-company quota (`company_plans.storage_quota_bytes`); its
  branch returns before any of this.

## Data model

Revive `trip_photos` as the album row and add a link table, rather than widen
`expense_attachments`:

| Table                 | Holds                                    | Visibility                            |
| --------------------- | ---------------------------------------- | ------------------------------------- |
| `trip_photos`         | a group photo or PDF; `content_type` new | every member                          |
| `trip_photo_links`    | (photo, bill) pairs, many bills a photo  | every member                          |
| `expense_attachments` | bill attachments, unchanged              | `group` or `parties` (RLS), unchanged |

Why not one table: `expense_attachments` belongs to one expense, carries
`parties` visibility, and is capped per expense (`waves_attachment_cap`). Making
its expense nullable and many-valued would touch the party-only privacy rule and
the cap on every query. The album is many-to-many, group-visible and uncapped by
count, so it stays its own table and the grid unions the two on the phone.

- `trip_photo_links (id, photo_id, expense_id, group_id, created_by, created_at,
updated_at, updated_seq, deleted_at)`, unique `(photo_id, expense_id)`.
  Seq-stamped and soft-deleted, so an unlink reaches every phone through the
  pull; re-linking revives the same row.
- The old single `trip_photos.expense_id` is copied into links and **dropped**,
  so a link lives in one place.
- **Linking an existing group photo to a bill creates a link row; no bytes are
  copied and no storage is charged.** That is why "Choose from group photos"
  works offline and at the storage limit.
- `trip_photos.content_type`: `image/jpeg|png|webp|heic|heif` or
  `application/pdf`. The phone shows a PDF as a page, never decodes it as an
  image.
- Both tables ride the sync mirror like `trip_plan_items` (ADR-005): pulled per
  group as the caller, written through the queue as `trip_photo.add`,
  `.caption`, `.link`, `.unlink`, `.replace`, `.delete`.

## Rules (all server-side)

Definer RPCs, actor from the session, company groups refused (`COMPANY_GROUP`),
no anon:

| RPC                              | Who               | Notes                                                   |
| -------------------------------- | ----------------- | ------------------------------------------------------- |
| `waves_add_trip_photo`           | any member        | path must be `<groupId>/…`; type checked; optional bill |
| `waves_link_trip_photo`          | any member        | bill must be live and in the same group; max 50 a photo |
| `waves_unlink_trip_photo`        | any member        | tombstone; photo stays                                  |
| `waves_set_trip_photo_caption`   | uploader or admin | 500 characters                                          |
| `waves_replace_trip_photo_image` | uploader or admin | keeps id, caption, links; returns the old path          |
| `waves_remove_trip_photo`        | uploader or admin | was any member; tombstones the photo and its links      |

The byte door matches: `r2-sign` already lets only the uploader (storage ledger
owner) or an admin overwrite or delete a `trip-photos` object, and refuses
company groups. It now takes `application/pdf` in `trip-photos` only, and checks
the type that actually landed at commit.

## Privacy

- Group photos are visible to every member, as the bills are. A `parties`
  attachment stays party-only: it is RLS-filtered, so a non-party's phone never
  receives the row and the tab simply does not show it.
- RLS alone does not cover a row already cached: a payer who synced a
  party-only attachment and is later taken off the bill keeps the mirror row,
  because nothing tombstones it. The grid therefore applies the server's party
  rule itself (payer or author of the bill's current version, as in
  `waves_is_expense_party`) and hides a party-only attachment from anyone else.
  A fresh signed read of its bytes is still refused by the byte door.
- EXIF (location, camera) is stripped on the phone before upload.
- A delete frees the uploader's bytes (`r2-sign` delete); the orphan sweep is
  the backstop.

## Build order

1. **Data (this plan's PR B):** migration `20270419090000_group_photos`, sync
   pull + `trip_photo.*` mutations, mirror materialiser, `r2-sign` PDF,
   25 MB free cap, 500 MB paid cap, data hooks, tests. Deploy before any client ships.
2. **Grid tab:** one hook unioning group photos, bill attachments and legacy
   receipts; its own Photos pill (Map stays a tab), FlashList grid with day
   headers, empty state. No filter chips; the storage meter lives in group
   settings (both changed after phone testing). Add `trip-photos` to the thumbnail
   buckets (images only, not PDFs).
3. **Viewer:** `ZoomableGallery` plus info sheet, caption edit, linked bill
   cards, download, share; a PDF opens in the system viewer.
4. **Add and actions:** add sheet (camera, multi-pick, scan hand-off), upload
   queue with progress and offline wait, link picker, replace, delete confirm,
   storage-full state.
5. **Multi-select:** long-press mode, bulk link, download, share, delete.
6. **From the bill:** widen `ExpenseReceipts` into the bill's Photos strip
   (receipt plus linked photos), unlink on the tile, "Choose from group photos".

## Still open

- Does the per-group receipt cap apply to a photo linked to a bill? Assumed
  **no**: a link copies nothing; only bytes are capped.
- Can a bill's receipt be unlinked into a plain group photo? Assumed no for v1:
  receipts stay on their bill (delete or replace only).
- An installed app that does not know the two tables skips their rows while
  its cursor moves on, so after updating it would not see photos added in the
  meantime. PR 2 must make an app that first learns these tables re-pull them
  (the same gap every new mirror table has had, A87 included).
