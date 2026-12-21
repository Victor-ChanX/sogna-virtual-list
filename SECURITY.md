# Security policy

## Supported versions

This project is before 1.0, so only the latest minor version receives fixes.

| Version | Supported |
| --- | --- |
| 0.4.x (latest: 0.4.1) | Yes |
| 0.4.0 | No — deprecated, published without its build output |
| < 0.4 | No |

## Reporting a vulnerability

Please **do not** open a public issue, discussion, or pull request for a
security problem.

Report it privately through GitHub instead:
[Report a vulnerability](https://github.com/Victor-ChanX/sogna-virtual-list/security/advisories/new)
(the **Security** tab → **Report a vulnerability**). Only the maintainers can
see the report.

Please include:

- the affected version,
- what an attacker can do, and under which conditions,
- steps or code to reproduce it.

## What happens next

This is a small project maintained by one person, so reports are handled on a
best-effort basis. You will get a reply in the advisory thread, and the fix,
the release that contains it, and the advisory will be coordinated with you
there. If you would like to be credited, say so in the report.

## Scope

`sogna-virtual-list` is a client-side React component with no runtime
dependencies other than React. It renders the content your `ItemContent`,
`GroupHeader`, and other slot components return, and does not itself inject
HTML or evaluate strings.

Out of scope:

- Vulnerabilities in content your own components render (for example
  unsanitized HTML passed to `dangerouslySetInnerHTML`).
- Development dependencies that are not part of the published package.
