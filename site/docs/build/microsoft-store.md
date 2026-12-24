---
title: The Microsoft Store
description: What the Store asks of a browser, and the steps to publish JBrowser there.
---

JBrowser isn't in the Microsoft Store. These are the steps, as of December 2026. Two things need sorting out first.

## Before anything else

**The engine's age.** [Store policy 10.2.1](https://learn.microsoft.com/en-us/windows/apps/publish/store-policies) only
allows browsers built on Chromium or Gecko, no more than two major versions behind the newest, with security fixes
applied promptly. JBrowser 3 is on Gecko, but on Firefox ESR 153, while the newest Firefox is 162. ESR is supported and
patched by Mozilla, but by the letter it's too old. So either:

- ask Microsoft whether ESR counts, through Partner Center's support, before you do the rest; or
- move the Store's JBrowser to the normal Firefox release, which means a new version every four weeks.

**The update check.** The Store updates its own apps, so a Store build must have `jbrowser.updates.check` off and no
*Check for updates*.

## Which kind of package

| | MSIX package | Setup file by link |
|---|---|---|
| Who signs it | Microsoft, free | You, with a trusted certificate, and every program file inside too (policy 10.2.9) |
| Who hosts it | Microsoft | You, at a versioned HTTPS address whose file never changes |
| Updates | The Store | You |

JBrowser has no certificate, so **MSIX is the way**. Firefox itself is in the Store as one.

## Steps

1. **Open a developer account** at [storedeveloper.microsoft.com](https://storedeveloper.microsoft.com/). It's
   [free for individuals](https://learn.microsoft.com/en-us/windows/apps/publish/whats-new-individual-developer) and
   needs a Microsoft account, a government ID and a selfie. A person has to do this.
2. **Reserve the name.** In [Partner Center](https://partner.microsoft.com/dashboard): *Apps and games › New product ›
   MSIX or PWA app*, then "JBrowser". If it's taken, choose another; names must be unique (10.1.1).
3. **Copy the identity** from *Product management › Product identity*: `Identity/Name`, `Identity/Publisher` and
   `PublisherDisplayName`.
4. **Make the package** from a finished build, with those three values:

    ```powershell
    powershell -NoProfile -ExecutionPolicy Bypass -File mozsh.ps1 "./mach repackage msix --help"
    ```

    Firefox's build can do this, but JBrowser hasn't used it yet. Expect to adjust the manifest in
    `browser/installer/windows/msix`: name, pictures, and no Mozilla names.
5. **Test it.** Install the package on a test PC, then run the *Windows App Certification Kit* (part of the Windows SDK)
   on it.
6. **Fill in the submission:**

    | Page | What to enter |
    |---|---|
    | Pricing and availability | Free, all markets |
    | Properties | Category *Utilities & tools*; privacy policy `https://jbrowser.app/privacy/`; website; support contact |
    | Age ratings | The questionnaire. Say that it's a browser with unrestricted internet access |
    | Packages | The `.msix` or `.msixupload`, for desktop |
    | Store listing | Description, at least one screenshot (1366 × 768 or larger; the website's fit), the logo |
    | Submission options | Why it needs `runFullTrust`: "A desktop web browser based on Firefox: Win32 processes with their own sandbox." |

7. **Notes for certification**: say it's Gecko, which release, and where the source is.
8. **Submit.** Certification usually takes up to three working days. If it's refused, the report names the policy.
9. **Every Firefox security release** then needs a new submission, promptly, or the app breaks 10.2.1.
