# Where the API base comes from

One question, "what is the base URL the page should talk to?", was answered in ten files with eight
different rules. This is what each one decided, so that replacing one with another is a decision
rather than a tidy-up.

`frontend/js/api-config.js` resolves the answer once, on 22 pages: the `?api=` override, the stored
override (sanitised, and deleted on sight when it is not this origin or a loopback address), and
whether this origin serves the API. It publishes:

- `HYT_API_CONFIG.baseUrl` the resolved base, `/api/v1` on any http(s) page, empty on `file://`
- `HYT_API_CONFIG.useServer` whether an API answers at that base
- `HYT_API_BASE` the base when `useServer`, otherwise an empty string

Every local `apiBase()` re-derives something from those three. The three states below are: **server**
(`useServer` true), **static** (GitHub Pages, `useServer` false), **file** (`file://`, `useServer`
false).

| File | Rule | server | static | file | Converted? |
| --- | --- | --- | --- | --- | --- |
| `cv-match.js` | `HYT_API_BASE`, else `/api/v1`, trailing slash trimmed | base | `/api/v1` | `/api/v1` | yes, `HYT_CORE.apiBase()` |
| `cv-text.js` | the same, and it had a second dead copy of it (`var API`) | base | `/api/v1` | `/api/v1` | yes, `HYT_CORE.apiBase()` |
| `student-profile.js` | `HYT_API_CONFIG.baseUrl`, else `/api/v1` | base | `/api/v1` | `/api/v1` | yes, `HYT_CORE.apiBase()` |
| `students-directory.js` | the same | base | `/api/v1` | `/api/v1` | yes, `HYT_CORE.apiBase()` |
| `achievements.js` | `HYT_API_BASE`, else `/api/v1` | base | `/api/v1` | `/api/v1` | no, same rule, converts with its page |
| `admin-accounts.js` | `HYT_API_BASE`, else `/api/v1` | base | `/api/v1` | `/api/v1` | no, same rule, converts with the admin pages |
| `admin-pipeline.js` | `HYT_API_CONFIG.baseUrl`, else empty | base | `/api/v1` | **empty** | no: on `file://` it must not ask a server, so the console reads the shipped report |
| `course-skills.js` | `HYT_API_CONFIG.baseUrl` only when `useServer`, else empty | base | **empty** | **empty** | no: an empty base means "fetch the same origin", which is what its caller wants |
| `roadmap-graph.js` | `HYT_API_BASE` when it is a string, else empty | base | **empty** | **empty** | no: the same same-origin decision |
| `catalog-store.js` | re-reads `?api=` and `localStorage.hytApiBase` itself, strips a trailing `/api/v1`, returns origin + `/api/v1` | base | `/api/v1` | `/api/v1` | **no, and it should not be converted as it stands** |

The last row is the one that matters. `api-config.js` accepts a stored override only when it is this
origin or a loopback address, and deletes a stored value that is neither, because a link that once
pointed the page at a foreign host kept sending the session token there. `catalog-store.js` reads
the same stored value without that check. Converting it to `HYT_CORE.apiBase()` would fix that by
accident, which sounds good until it is the change that alters where the people section talks to on
a page opened with `?api=`. It is a behaviour fix with its own reason and its own test, not a line in
a de-duplication pass.

`HYT_CORE.apiBase()` is the rule the top six rows share: `HYT_API_CONFIG.baseUrl`, else
`HYT_API_BASE`, else `/api/v1`, trailing slashes trimmed. It reproduces all three states for every
file that has been converted, which is what `tests/shared-core.test.js` holds: every file that still
defines its own `apiBase` is named there with its reason, and the list can only shrink.
