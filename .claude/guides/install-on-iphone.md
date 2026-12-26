# Install MyTracker on the iPhone (free Apple ID)

For the owner. Takes about 20 minutes the first time. Steps marked **once** are only needed the first time.

## 1. Set up the PC (once)

1. Install **iTunes** and **iCloud** for Windows **from apple.com**, not the Microsoft Store (Sideloadly needs the apple.com versions). On apple.com, search "iTunes for Windows" and "iCloud for Windows" and use the direct download links there. If you already have the Microsoft Store versions, uninstall them first.
2. Install **Sideloadly** from https://sideloadly.io (Windows version).
3. Restart the PC.

## 2. Free the band (once)

The band is paired with this PC from the PC test. A band talks to one device at a time:

1. Windows **Settings → Bluetooth & devices**, find **Galaxy Fit3 (F7B1)** → **Remove device**.
2. On the band: **Settings → General → Reset** (it erases the band's data again).

## 3. Get the app file

1. Open https://github.com/tonystark5683/mytracker/actions and click the newest green **iOS unsigned dev build** run.
2. At the bottom, under **Artifacts**, download **MyTracker-dev-ipa** (you need to be signed in to GitHub).
3. Unzip it: you get **MyTracker-dev.ipa**.

## 4. Install with Sideloadly

1. Connect the iPhone to the PC with a cable. Unlock it and tap **Trust** if asked.
2. Open Sideloadly. It should show your iPhone at the top.
3. Drag **MyTracker-dev.ipa** onto Sideloadly.
4. Enter your **Apple ID** email (a spare Apple ID is safer). Click **Start**, then enter the Apple ID password when asked. If Apple asks for a code, enter it.
5. Wait for **Done**.

## 5. Allow it on the iPhone (once)

1. **Settings → Privacy & Security → Developer Mode** → on → restart the iPhone → confirm **Turn On**. (The switch appears only after the first sideloaded app.)
2. **Settings → General → VPN & Device Management** → your Apple ID → **Trust**.

## 6. Open it

1. On the PC: in VS Code, the dev server must be running (Claude starts it: `npx expo start --lan` in `mobile/`).
2. Open **MyTracker** on the iPhone. It shows the development launcher: pick the server listed, or scan the QR code with the iPhone Camera.
3. Allow **Bluetooth** when asked. Sign in. Open the **Band** tab → **Scan for my band** → tap the band → **accept the pairing request on the iPhone and the band**.

## Every 7 days

A free Apple ID's signature lasts 7 days. Repeat step 4 with the same file (or let Sideloadly's auto-refresh do it while the PC is on the same Wi-Fi). Your data on the phone stays.

## If something goes wrong

- Sideloadly can't see the iPhone: reinstall iTunes from apple.com, use another cable, unlock the phone.
- "Unable to verify app" on the iPhone: do step 5 again.
- Band not found: make sure it was removed from Windows and reset, and the screen is on.
- Pairing fails: forget the band in iPhone **Settings → Bluetooth** (if listed), reset the band, scan again.
- Anything else: in the Band tab tap **Share** on the protocol log and send it to Claude.
