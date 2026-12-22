# Dailygo design

Logo, icons, illustrations, tokens and component designs for Dailygo. Design files only: nothing in `src/` or `public/` is changed.

| Folder | Contents |
|---|---|
| `logo/` | Mark, wordmarks (outlined paths), one-colour and maskable icon |
| `icons/` | 24 px stroke icons, `currentColor` |
| `illustrations/` | Empty states and brand pattern |
| `screens/` | Static HTML for each design board |
| `previews/` | PNG of each board |
| `tokens.json` | Colours, note colours, radii, spacing |

## Applying the brand

- Copy `logo/mark.svg` to `public/icon.svg`.
- Add `logo/app-icon-maskable.svg` to `public/manifest.json` with `"purpose": "maskable"`.
- Replace the emoji icons in `AppShell`, `NoteEditor` and `NotificationCenter` with the SVGs in `icons/`.

## Boards

### Logo

![Logo](previews/Logo.png)

### Icon set

![Icon set](previews/Icons.png)

### Illustrations and graphics

![Illustrations and graphics](previews/Graphics.png)

### Foundations

![Foundations](previews/Foundations.png)

### Buttons, inputs and controls

![Buttons, inputs and controls](previews/Controls.png)

### Navigation

![Navigation](previews/Navigation.png)

### Notes components

![Notes components](previews/NoteParts.png)

### Calendar components

![Calendar components](previews/CalendarParts.png)

### Dialogs

![Dialogs](previews/Dialogs.png)

### Feedback and empty states

![Feedback and empty states](previews/Feedback.png)

### Notes, desktop

![Notes, desktop](previews/ScreenNotes.png)

### Calendar, desktop

![Calendar, desktop](previews/ScreenCalendar.png)

### Settings, desktop

![Settings, desktop](previews/ScreenSettings.png)

### Sign in and shared pages

![Sign in and shared pages](previews/ScreenPublic.png)

### Phone screens

![Phone screens](previews/ScreenPhones.png)

### Notes, dark mode

![Notes, dark mode](previews/ScreenDark.png)

### Calendar, dark mode

![Calendar, dark mode](previews/ScreenDarkCalendar.png)
