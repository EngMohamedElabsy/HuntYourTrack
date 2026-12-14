# UX&UI New

The screens Mohamed designed, kept here so every lane can open them instead of hunting for them in a chat.

One image per screen. Name each file by its screen number and its screen name, so a frame can be paired with the build without guessing which picture is which:

```
01-overview.png
02-catalogue.png
03-saved.png
...
```

Any format is fine. PNG, JPG and PDF all work. If a screen has more than one state, add the state after the name: `03-saved-empty.png`, `03-saved-filled.png`.

## The twelve student screens this set was written against

The student lane recovered these from the stylesheet, in the order the dock lists them:

1. Overview
2. Catalogue
3. Saved
4. My track
5. Roadmaps
6. CV & ATS
7. Achievements
8. Support chat
9. Profile
10. Settings
11. Entry
12. Every control

## Employer and admin screens

They go in this same folder, in their own subfolders, when their frames arrive:

```
docs/design/UX&UI New/employer/
docs/design/UX&UI New/admin/
```

Same naming rule inside each one.

## When a screen changes

Add the new frame beside the old one with the same number and name and a date on the end, rather than replacing it. The build can then be compared against the frame it was drawn from, and against the one it replaced.
