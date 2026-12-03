# Trial notes: what people at the real screen found

## What this is, and what it is not

This is one screen in one office in Daejeon (South Korea), shown over 3 to 4 December 2026, as told by the author. It is not a deployment, not a user study and not a measurement. A handful of people looked at it and some of them said what they saw. Nothing here is a sample, and no sentence below should be read as a rate or a trend.

The run counters of the screen itself (hours shown, page turns, fetches, failures) are on page 910 while the kiosk runs. They are not copied into this file.

Each entry says what was found, what was changed and which requirement holds the change. The requirement texts are in `.kiro/specs/`.

## Issues found by people at the screen

### 1. F5 was HOLD, not reload

- Found: a visitor pressed F5 to reload the page and got HOLD instead, because the page mapped F5 to HOLD and cancelled the browser's own action.
- Changed: HOLD and REVEAL moved to the keys `h` and `r`. F5, F6 and every key with Ctrl, Alt or Meta now reach the browser, and a test pins it. Page 101 and the README name only the keys that work.
- Requirement: REQ-166 and REQ-167 (Round 2, `authentic-display`).

### 2. A machine timestamp read as "date to time"

- Found: the line above the red key read `Fetched: 2026-12-03T08:26:38Z`. The person read the date, the letter T and the time as one run of characters and asked whether it was meant. It was also in UTC, not the time where the screen stands.
- Changed: every page that shows a fetch or settlement time draws it in the viewer's local time in the style of the header clock, for example `Fetched: 03Dec 17:26 +09:00`. The stored and cached value stays ISO, and page 900 shows the ISO value of the last fetch.
- Requirement: REQ-247 (Rules round 3, amendment 1, `page-from-api`).

### 3. World earthquakes read as local

- Found: the person asked "Were there really earthquakes? Something that size should have been on the news." Page 300 lists the world's earthquakes of magnitude 4.5 and above over the last day (USGS world feed), but its title said only EARTHQUAKES, and on a noticeboard in Korea it read as local news.
- Changed: the title is now WORLD EARTHQUAKES, the large heading reads `WORLD EARTHQUAKES M4.5+ 24H`, the count row says worldwide, and the index and the kiosk countdown say "World quakes" and "WORLD EARTHQUAKES". The data did not change.
- Requirement: REQ-249 (Trial round, `authentic-display`).

### 4. Fullscreen was lost on every reload

- Found: with the `f` key the screen was fullscreen, and after every reload it was not. That is a browser rule: a page may enter fullscreen only after a user gesture, so a reload cannot keep it.
- Changed: no code. The pages and the README now say what works for a display that runs for days: the browser's own fullscreen, F11 on Windows and Linux or Ctrl+Cmd+F on macOS, which survives reloads. The text is on pages 101 and 110 and in the README kiosk section. The `f` key stays for a quick look.
- Requirement: REQ-250 (Trial round, `authentic-display`).

### 5. "Put my market's auction prices on it"

- Found: a request, not a defect. The screen stands in an office at the Daejeon Noeun wholesale produce market, and the person reads those prices every morning. The prices need a secret key, so the browser cannot fetch them.
- Changed: pages 620 (DAEJEON AUCTION) and 621 (AUCTION MOVERS). A scheduled GitHub Actions job fetches the data with the key and commits market totals per item to `data/auction/latest.json`; the site reads that file. The schedule is switched off at the submission deadline, so the repository does not change during judging and the pages keep the last settled day fetched before it. The pages name the settled day and never call it today's auction. The first real run of the job then showed two defects in the tool (seafood rows in the produce table, and a settled day on which only one produce house had reported), which were fixed in the next amendment.
- Requirement: REQ-229 to REQ-242 (Rules round 3) and REQ-243 to REQ-248 (amendment 1), both in `page-from-api`.

## One reaction

As reported by the author, not recorded: a friend who saw the screen in the office said it felt warm and old-fashioned, "not like something an AI made, more like a game from childhood".

This is one remark, second-hand, from one person. It is not a survey and it says nothing about anyone else.
