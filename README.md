# Daybreak

A calm, offline-first alarm clock you can install from the browser.

**Live app:** <https://adityaa471.github.io/daybreak/>

Daybreak is a static PWA with no build step and no backend. Alarms and preferences stay in `localStorage` on the device.

## Features

- Live clock, greeting, and a calm animated sunrise interface
- Repeating alarms by weekday or one-time alarms
- Three synthesized alarm sounds generated with the Web Audio API
- Full-screen ringing experience with snooze and dismiss
- Vibration where supported
- Optional notifications and app badge
- Screen Wake Lock for the 10 minutes before an alarm
- 12/24-hour time, volume, and snooze-length preferences
- Installable on Android, iPhone, and desktop
- Offline support after the first load
- Delete-undo, focus trapping, keyboard support, and screen-reader labels

## Run locally

From this folder:

```powershell
python -m http.server 8080
```

Then open <http://localhost:8080>.

A secure context is required for service workers and installation. `localhost` counts as secure, so installation works on the desktop where the server is running. To install on a phone, host the folder over HTTPS (for example GitHub Pages, Netlify, or Cloudflare Pages).

## Install

### Desktop

Open the HTTPS site in Chrome or Edge, then use the install icon in the address bar or the browser menu and choose **Install Daybreak**.

### Android

Open the site in Chrome, open the browser menu, and choose **Install app** or **Add to Home screen**.

### iPhone / iPad

Open the site in **Safari**, tap **Share**, choose **Add to Home Screen**, and tap **Add**.

## Browser alarm limitations

This is a web app, not a native alarm. Mobile browsers can suspend background tabs, and no web API can guarantee a sound at an exact time while the browser is closed.

For reliable wake-ups:

1. Keep Daybreak open, or recently opened, when an alarm is due.
2. Allow notifications and keep the screen awake near alarms.
3. Use the phone's built-in clock as a backup for alarms you absolutely cannot miss.

The **How alarms work** sheet inside the app explains this in plain language.

## Files

```text
index.html               App structure
styles.css               Responsive visual design and animations
app.js                   State, scheduling, audio, notifications, UI behavior
manifest.webmanifest     PWA metadata, icons, and app shortcuts
sw.js                    Offline app-shell cache and notification clicks
assets/fonts/            Self-hosted Manrope and Instrument Serif fonts
assets/icons/            Generated PNG app icons
scripts/make-icons.mjs   Dependency-free icon generator
```

## Data and privacy

There are no accounts, analytics, network requests, or uploads. All alarm data is stored locally under the `daybreak.state.v1` localStorage key.

Clearing site data or uninstalling the browser app will remove the saved alarms.
