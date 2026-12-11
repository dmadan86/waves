# Scan-to-download QR codes

Every code opens `https://wavs.co.in/get`. That link sends an Android phone to Google Play and an iPhone or iPad to the App Store. Anything else, such as a laptop, gets a small page with both store badges. The `?s=` part tells us which poster the scan came from.

| File                                     | Use it for                         | Opens                                      |
| ---------------------------------------- | ---------------------------------- | ------------------------------------------ |
| `waves-get.svg` / `.png`                 | Anything without its own code      | `https://wavs.co.in/get`                   |
| `waves-get-restaurant.svg` / `.png`      | Table tents, bill folders, counter | `https://wavs.co.in/get?s=restaurant`      |
| `waves-get-bikers.svg` / `.png`          | Riding clubs, group rides          | `https://wavs.co.in/get?s=bikers`          |
| `waves-get-instagram.svg` / `.png`       | Instagram posts and stories        | `https://wavs.co.in/get?s=instagram`       |
| `waves-get-flyer.svg` / `.png`           | Printed flyers and handouts        | `https://wavs.co.in/get?s=flyer`           |
| `waves-get-college.svg` / `.png`         | Campus notice boards, fests        | `https://wavs.co.in/get?s=college`         |
| `waves-get-that-one-friend.svg` / `.png` | "Send this to that one friend"     | `https://wavs.co.in/get?s=that-one-friend` |

Use the **SVG** for print, because it stays sharp at any size. Use the **PNG** (2048 × 2048) where a design tool or social app needs an image.

## Printing

- **Minimum size: about 2.5 cm × 2.5 cm**, including the white border. Go bigger for anything read from more than an arm's length away (roughly 1 cm of code for every 10 cm of distance).
- Keep the white border (the quiet zone) and keep the code black on white. Do not recolour, invert, stretch or crop it.
- **Test-scan before printing.** Scan the final proof with an Android phone and an iPhone, using each phone's normal camera app, and check that it opens the right store.

## Where scans show up

- **Admin > Website > Traffic.** Each scan is counted as a page view on `/get/android`, `/get/ios` or `/get/fallback` (under Pages), with the `s=` value as its source (under Sources) and the campaign under Campaigns. It also records the country and the device type. No IP address or cookie is stored. Visitors who send Do Not Track or Global Privacy Control are not counted, and neither are bots.
- **Google Play Console > Store listing acquisition.** Play receives `utm_source=<s>&utm_medium=qr` as the install referrer.
- **App Store Connect > App Analytics > Campaigns.** Apple receives the source as the campaign token (`ct`). Apple only reports campaigns when the link also carries the provider token (`pt`). Set `APP_STORE_PROVIDER_TOKEN` on the website's Vercel project to add it.

An optional `&campaign=<name>` (for example `?s=flyer&campaign=diwali`) is passed on to Play and to our own counter.

## Regenerating

```sh
pnpm --filter @waves/website qr              # rewrite every file, then decode each PNG back
pnpm --filter @waves/website qr -- --check   # only decode the committed PNGs
```

`generate.mjs` uses error correction level H with a 4-module quiet zone. It places the Waves mark (`website/public/brand/waves-mark.svg`) in the centre on a white rounded backing that is no more than 20% of the width. It then decodes every PNG with jsQR, at full size and at 300 px, and fails unless each one reads back as its exact URL. To add a channel, add its name to `SOURCES` in the script. Names must be lowercase letters, digits and `-`, at most 40 characters.
