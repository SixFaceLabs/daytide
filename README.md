# DayTide

Browser reminders for water, eye breaks, stretching, medicine and anything else you add,
with a task list and sticky notes.
Everything is stored in your browser. There is no account, server or tracking.

Made by [SixFace Labs](https://github.com/SixFaceLabs).

![DayTide](store/images/marquee-1400x560.png)

## Install

DayTide is free. Get it from your browser's store:

- **Chrome and Brave:** [Chrome Web Store](https://chromewebstore.google.com/detail/dgeinlmnlaipchnieolifhlfihlbdkbp)
- **Edge:** [Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/npjhfjhpoebnafcofcaipmllnginclaa)
- **Firefox 140+:** [Firefox Add-ons](https://addons.mozilla.org/firefox/addon/daytide/)

After installing, pin DayTide, open it, then use **Settings > Send a test notification**
to check notifications.

## Good to know

- Reminders only appear while the browser is running. A missed timed reminder is
  delivered when the browser opens again; a missed repeating one is skipped.
- Clicking a notification counts as Done. Firefox notifications have no buttons, so
  snooze from the popup there.
- If your computer blocks notifications, turn on **Show reminders in a small window**
  in Settings. When another program covers it, its taskbar button flashes.
- Alt+Shift+S opens a new sticky note in its own window. Change the keys at
  `chrome://extensions/shortcuts`.

## Run it from the code

**Chrome, Edge, Brave, Opera**

1. Open `chrome://extensions` (Edge: `edge://extensions`).
2. Turn on **Developer mode**.
3. Click **Load unpacked** and choose the `extension` folder.

**Firefox 140+** (temporary, until Firefox closes): run `npm run build`, open
`about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on** and choose
`dist/firefox/manifest.json`.

## Code

- `extension/core.js`: scheduling rules and the ready-made reminders (`PRESETS`)
- `extension/background.js`: alarms, notifications, badge
- `extension/popup.js`, `popup.css`, `dom.js`: the interface
- `extension/notes.js`, `note.html`, `note.js`: sticky notes and their pop-out window
- `extension/scene.js`: the sky and water at the top of the popup
- `extension/icons.js`, `extension/art`: reminder icons and their categories
- `npm test`: tests for the scheduling rules (Node 22+, nothing to install)
- `npm run build`: makes the store packages in `dist`

## Publishing

`store/listing.md` has the listing text, privacy answers and which file goes where.
The name shown in the popup comes from `short_name` in `extension/manifest.json`.

## Licences

The icons and font come from open-source projects; their licences are in
`extension/LICENSES.txt`. DayTide's own code is copyright SixFace Labs.
