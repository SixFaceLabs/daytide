# Store listing

Copy these into the store forms. Images are in `store/images`, packages in `dist`.

## Name
DayTide: Reminders, Tasks & Sticky Notes

## Short description (132 characters at most)
Reminders to drink water, take breaks and stretch, plus a simple task list and sticky notes. Private, no account needed.

## Description

Hours at a screen go by fast. DayTide taps you on the shoulder when it is time to drink some water, look away from the screen, stretch, take your medicine or do anything else you choose. Your task list and sticky notes are right there too.

READY WHEN YOU ARE
• 56 ready-made reminders for health, movement, food, work, home and mind
• Add one with a single click, or change its timing and wording first
• Write your own and pick from more than 60 icons

ON YOUR SCHEDULE
• Repeat every few minutes, at a set time on the days you choose, or just once
• Active hours keep repeating reminders quiet in the evening
• Pause everything for 30 minutes, an hour, two hours or until tomorrow

TASKS
• Type a task, press Enter, tick it off
• Add a reminder time to any task that needs one

STICKY NOTES
• Jot things down in four colours, saved as you type
• Pop a note out into its own small window, or press Alt+Shift+S for a new one (you can change the keys)

EASY TO KEEP UP WITH
• Answer from the notification: Done, or Snooze
• Notifications blocked on your computer? Show reminders in a small window instead
• Set a daily goal, such as 8 glasses of water, and watch it fill up
• A friendly greeting for the time of day, with your name if you like
• The tide rises as your next reminder gets closer
• The sky follows your clock: sunrise, daylight, sunset, then the moon in its real phase. Set your own sunrise and sunset times
• Light and dark themes, and calmer motion if your system asks for it

PRIVATE
• No account, no ads, no tracking
• Your reminders, tasks and notes are stored only in your browser

Reminders appear while your browser is running. If a timed reminder was missed while it was closed, you will see it when you open the browser again.

DayTide is a general reminder tool, not a medical device. Do not rely on it alone for critical medication.

## Category
Chrome: Well-being. Edge: Productivity. Firefox: Alerts & Updates. (Pick the closest if a store has renamed them.)

## Privacy questions

**Single purpose:** Helps the user remember things: timed reminders, a task list with optional reminder times, and short notes.

**Why each permission is needed**
- `alarms`: wakes the extension when a reminder is due.
- `notifications`: shows the reminder.
- `storage`: saves the user's reminders, tasks, notes and settings in their own browser.

**Remote code:** No. All code is in the package.

**Data collected:** None. Tick no data types, then tick the certification statements.

**Privacy policy:** https://github.com/SixFaceLabs/daytide/blob/main/store/privacy-policy.md

## Images

| File | Where it goes |
|---|---|
| `images/screenshot-1.png` to `screenshot-5.png` (1280x800) | Screenshots, all stores |
| `images/promo-440x280.png` | Chrome and Edge small promo tile |
| `images/marquee-1400x560.png` | Chrome and Edge large promo tile |
| `logo-300.png` | Edge store logo |
| `../extension/icons/128.png` | Chrome store icon |

## Packages

| Store | File |
|---|---|
| Chrome Web Store, Edge Add-ons | `dist/daytide-chrome-1.6.0.zip` |
| Firefox Add-ons | `dist/daytide-firefox-1.6.0.zip` |

For an update, raise `version` in `extension/manifest.json`, then run `npm test` and `npm run build`.

## Firefox differences

Firefox notifications have no Done and Snooze buttons. Use the same description, but replace
"Answer from the notification: Done, or Snooze" with:

• Click a notification to mark it done, or open DayTide to snooze it

**Notes for reviewers:** No account is needed. The code is not minified or bundled, and the extension makes no network
requests. For an instant notification, open Settings and click "Send a test notification". For a real reminder, choose
Add, "Create your own", and set "Minutes between reminders" to 1. Repeating reminders stay quiet outside the active
hours in Settings (9:00 to 21:00 by default).
