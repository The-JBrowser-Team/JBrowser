# Contributing

Thank you for helping.

1. [Set up and build](https://jbrowser.app/docs/latest/build/setup.html). The first build takes a few hours, most of
   them waiting; after that, a change to the interface takes seconds.
2. Branch from `main`.
3. Make the change. [Changing something](https://jbrowser.app/docs/latest/build/changing.html) says which file to edit
   and what to run.
   - JBrowser's code goes into its own files. Keep patches to Firefox's files as small as they can be.
   - A new action goes into `JBCommands` (`commands.js`), so it's in the Lazy Toolbar and the shortcut sheet by itself.
   - Few words in the interface. If a control needs a paragraph, change the control.
   - Move things with `transform` and `opacity` only, and respect reduced motion.
4. Run `python tests/ui_check.py`, and add a check for what you changed.
5. Look at it: dark and light, a narrow window, an incognito window.
6. Add a line under `## [Unreleased]` in [CHANGELOG.md](CHANGELOG.md), and open a pull request.

For documentation and the website you don't need a build: see
[The website](https://jbrowser.app/docs/latest/build/website.html).

By contributing you agree that your work is under the licence of the files you change: the [GNU GPL v3](LICENSE) or
later for JBrowser's own files, the Mozilla Public License 2.0 for patches to Firefox's.
