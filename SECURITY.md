# Security policy

## Supported versions

| Version | Security fixes |
|---|---|
| The newest JBrowser 3 | Yes |
| Older versions of JBrowser 3 | Please update |
| JBrowser 1 and 2 | No longer. Please move to [JBrowser 3](https://jbrowser.app/download/) |

Fixes in Firefox reach JBrowser with a new release, based on the next Firefox ESR. JBrowser tells you when there is one,
but doesn't install it by itself.

## Report a vulnerability

Please **do not open a public issue**. Instead:

1. Use **[Report a vulnerability](https://github.com/The-JBrowser-Team/JBrowser/security/advisories/new)**
   (also on the repository's **Security** tab), or
2. if that isn't available, open an issue titled "Security contact request" that contains **no details**, and a
   maintainer will get in touch.

Say which version, what an attacker could do, and how to reproduce it. Expect an answer within a few days. Once a fix is
released you'll be credited in the changelog, unless you'd rather not be.

## What belongs here

- A page that reaches JBrowser's own interface, or its settings
- Spaces that leak cookies, storage or their proxy into each other, or incognito windows that write to disk
- A user script or style that runs on sites, or in spaces, it isn't meant for
- Download protection that can be bypassed
- The import from JBrowser 2 exposing passwords
- The setup file, `install.ps1` or the update check accepting something we didn't publish

Bugs in Firefox itself, without JBrowser, should go to
[Mozilla](https://www.mozilla.org/en-US/security/bug-bounty/), who can fix them for everyone.
