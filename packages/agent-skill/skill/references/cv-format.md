# CV file format

The CV is one JSON file. Its shape is checked by the scripts before they do
anything, using the same rules as cv.lord2ve.tech. Fields you leave out
default to empty. Lengths are maximum characters.

```json
{
  "title": "Jane Doe – Backend Engineer",
  "template": "modern",
  "data": {
    "personal": { ... },
    "summary": "...",
    "experience": [ ... ],
    "education": [ ... ],
    "skills": [ ... ],
    "languages": [ ... ],
    "certificates": [ ... ],
    "projects": [ ... ]
  }
}
```

| Field | Notes |
|---|---|
| `title` | 1–120. The PDF's document title and the gallery entry's name. Defaults to `CV`. |
| `template` | One of `modern`, `dark`, `classic`, `minimal`, `executive`, `vibrant`, `ats`. See `templates.md`. |
| `data.summary` | 3000. A short profile paragraph. |

Every item in a list needs an `id`: any unique string (1–100), such as
`exp-1`, `exp-2`.

Text is shown as written in a single paragraph: line breaks and Markdown are
not rendered. Write descriptions as one or two plain sentences.

## `personal`

| Field | Max |
|---|---|
| `fullName` | 120 |
| `jobTitle` | 120 |
| `email` | 254 |
| `phone` | 40 |
| `city` | 120 |
| `linkedinUrl` | 2048. `linkedin.com/in/name` or a full URL. |
| `githubUrl` | 2048 |
| `profilePhoto` | 2048. For a PDF: a file path (relative to the CV file) or an `https://` URL. For publishing: an `https://` URL only. Leave empty for no photo. |

## `experience` (up to 30)

| Field | Max |
|---|---|
| `id` | 100 |
| `role` | 120 |
| `company` | 120 |
| `from` | 40. Shown as written, e.g. `Jan 2022` or `2022`. |
| `to` | 40. Ignored when `current` is true. |
| `current` | `true` shows "Present" instead of `to`. |
| `description` | 5000 |

## `education` (up to 20)

`id`, `degree` (160), `university` (160), `year` (40).

## `skills` (up to 100)

`id`, `name` (80).

## `languages` (up to 30)

`id`, `name` (80), `level`: one of `Basic`, `Intermediate`, `Advanced`,
`Native`.

## `certificates` (up to 50)

`id`, `name` (160), `issuer` (160), `date` (40), `credentialId` (120),
`url` (2048).

## `projects` (up to 50)

`id`, `title` (160), `description` (2000), `url` (2048).
