---
name: cv-maker
description: Builds a polished résumé/CV from the user's details with one of seven designed templates (modern, dark, classic, minimal, executive, vibrant, ATS). Produces an A4 PDF with real, searchable text on the user's machine, or publishes the CV to a shareable link on cv.lord2ve.tech. Use when the user asks to make, write, update, or export a CV or résumé.
---

# CV Maker

Turns what the user tells you about their work history into a finished CV,
using the templates of [CV Maker](https://cv.lord2ve.tech), an open-source
résumé builder.

There are two ways to deliver it. Ask the user which one they want if they
haven't said:

- **A. PDF file** (`scripts/render-pdf.mjs`): an A4 PDF made on this machine
  and saved next to the CV file. Its text is real text, so it can be searched
  and read by applicant tracking systems, and its links are clickable.
  Nothing leaves the machine except a profile photo download, if the photo is
  a URL.
- **B. Shareable link** (`scripts/publish.mjs`): uploads the CV to the public
  gallery on cv.lord2ve.tech and returns a link where anyone can view it and
  download it as a PDF.

## Setup, once

The scripts need Node.js 20 or newer and the libraries listed, at exact
versions, in `package.json` and `package-lock.json`. Ask the user before
installing anything, then run:

```bash
(cd <skill-dir> && npm ci)                            # the pinned libraries, from npm
(cd <skill-dir> && npx playwright install chromium)   # only for option A (PDF)
```

The second command downloads Playwright's own Chromium. If Google Chrome or
Microsoft Edge is already installed, the PDF script uses it and the second
command can be skipped.

The first PDF takes a few extra seconds: the script builds the page it prints
from the templates in `renderer/` and keeps the result in `renderer/dist/`.

## Steps

1. **Collect the facts.** Get the user's details from the conversation or
   from files they point you to (an old CV, a LinkedIn export). Ask for what
   is missing. Never invent employers, dates, degrees, numbers or skills.
   You may tighten wording the user gave you, but keep every claim theirs:
   don't join separate facts into a new one (a skill they listed is not
   proof they used it in a particular job).
2. **Write the CV file.** Create a JSON file (for example `cv.json`) in the
   format described in `references/cv-format.md`. `examples/example-cv.json`
   is a complete example. Every list item needs a unique `id`.
3. **Pick a template** with the user. `references/templates.md` describes the
   seven. Suggest `ats` when the CV goes through online job applications.
4. **Deliver it** with option A or B below.
5. Tell the user where the result is, and offer changes. To change the CV,
   edit the JSON file and run the same step again.

## A. PDF file

```bash
node <skill-dir>/scripts/render-pdf.mjs cv.json
node <skill-dir>/scripts/render-pdf.mjs cv.json --template ats --out Jane-Doe-CV.pdf
```

`--template` overrides the template in the file. Without `--out` the PDF is
saved as `cv.pdf` next to `cv.json`. Entries are never cut in half by a page
break; a long CV simply takes more pages.

## B. Shareable link

**Publishing makes the CV public.** It appears in the gallery at
cv.lord2ve.tech/cvs, where anyone can read it, including the email address
and phone number in it. Before publishing, tell the user this and get a clear
yes. Suggest leaving out the phone number or address if they prefer.

```bash
node <skill-dir>/scripts/publish.mjs publish cv.json   # prints the link
node <skill-dir>/scripts/publish.mjs update  cv.json   # after editing cv.json
node <skill-dir>/scripts/publish.mjs delete  cv.json   # takes it down
```

`publish` saves `cv.published.json` next to the CV. It holds the edit token
that `update` and `delete` need: keep it, don't share it, and don't commit it.
Without it the published CV can't be changed or removed. Publishing the same
file twice is refused: use `update` instead. A published CV can only use a
profile photo at an `https://` URL.

## Errors

- *does not match the CV format*: the listed fields are wrong or too long. Fix
  the JSON and run again. Limits are in `references/cv-format.md`.
- *Too many requests*: wait a minute and run again.
- *Profile photo skipped*: the PDF was made without the photo. Check the path
  or URL.
- *Cannot find package* or *libraries are not installed*: run the setup
  above.
- *No browser found*: run `npx playwright install chromium` in the skill's
  folder, or install Google Chrome.
- *needs Node.js 20 or newer*: ask the user to update Node.js.
