# Pill Relay

[Open Pill Relay](https://peterkuo.github.io/pill-relay/) · [All web apps by TaiOne](https://peterkuo.github.io/webApps/)

**Pill Relay** (`v001 · Beta`) is a 100% local, privacy-first web app for cross-generation and caregiver medication handoffs. Snap a close-up photo of pills or syringe markings (auto-cropped to exclude outer bag headers, names, and barcodes), generate a high-contrast bilingual **SOP Card PNG** and **RFC 5545 `.ics` daily alarms**, and pass a tiny **low-density Bitmask QR** so the next family member or caregiver can merge today's check-offs on their own device without double-dosing.

- **No upload, zero server**: Photos, notes, and schedules stay entirely in your browser (`localStorage`). Original full-resolution photos are discarded immediately after privacy cropping.
- **No camera needed to try**: Tap **Try Sample** on the home screen to load 4 realistic illustrated doses (tablet, capsule, calibrated 3.5 mL oral syringe, and bedtime oval pill) and test every export and QR relay workflow right away.
- **Bilingual caregiver labels**: Built-in medication timing and form phrases for Traditional Chinese, English, Bahasa Indonesia, Tiếng Việt, ไทย, Simplified Chinese, Japanese, and Korean. The interface itself supports 18 languages with automatic detection and English fallback.
- **Medical disclaimer**: Pill Relay is a visual-reminder helper only and does not replace a doctor's or pharmacist's instructions. Always verify doses against the original prescription. Do not enter patient names, national IDs, or medical record numbers.

## How it works

1. **Add dose**: Use **Live Camera**, **Camera / Photo** (`capture="environment"`), or **Use Sample Photo**. The default 142% center crop trims outer edges. Drag on the preview with **Blur brush** or tap **Mask edges** to irreversibly pixelate any remaining text. Toggle **mL line guide** to align syringe markings.
2. **Export SOP Card & Alarms**: Tap **SOP Card** to generate a 1080px high-contrast bilingual PNG with a bottom-right low-density Relay QR. Tap **Alarm .ics** to customize daily reminder times (`Morning`, `Noon`, `Evening`, `Bedtime`) and download an RFC 5545 calendar file (`-PT5M` and `PT0M` alerts) with zero patient PII.
3. **Relay QR handoff**: Tap each dose as given (`✓ Given`). Open **Relay QR** to show the oversized QR, copy the short alphanumeric code (`PR1:YYYYMMDD:COUNT:SEQ:MASK:CRC8`), scan with camera, import a LINE screenshot PNG, or paste the code. Safe merge (`OR`) prevents accidental double-dosing.

## Page views

On the official site, [GoatCounter](https://www.goatcounter.com/help/privacy) counts online page visits under the fixed path `/pill-relay/`. The request uses a fixed title and a random cache buster, excluding URL parameters, fragments, user input, and photos. Local previews, offline launches, and downloaded files skip counting.

## Updates and offline use

Browser tabs check for a new release on open or reload. Installed Home Screen apps keep a separate copy and update only via **? → Check for updates and install**. Both modes work offline after one online visit.

Press **Ctrl+S**, **⌘S**, or tap **? → Download offline HTML** to save a self-contained single-file `offline.html` that never updates itself and works via `file://` with zero network access.

- **iPhone / iPad (Safari)**: Share → Add to Home Screen → Add.
- **Android (Chrome)**: ⋮ menu → Install or Add to Home screen.

## Version history

Open **? → Version history** while online to open or download archived earlier releases (up to 3 recent shown first). Each archived release stores data separately.

## Development

Use Node.js 22.15+ or 24+ and Git from the project root:

```sh
node tools/icons.mjs
node tools/prepare-preview.mjs
node --test tools/verify.mjs
node tools/preview.mjs
```

## Author and license

I write under the pen name TaiOne, which sounds like Taiwan. If these little tools make your day a bit easier, I hope they’ll bring Taiwan a little closer to your heart.

- Code & assets: [MIT License](LICENSE)
- Third-party notice: `qr.js` incorporates the QR encoder and Reed-Solomon tables from [`@paulmillr/qr`](https://github.com/paulmillr/qr) 0.3.0 (MIT License, Copyright © 2023 Paul Miller).
- See [Rights](docs/RIGHTS.md) and [Handoff](docs/HANDOFF.md).
