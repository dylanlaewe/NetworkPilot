# NetworkPilot Personal macOS launcher

## What it is

`NetworkPilot Personal.app` is a small Apple Silicon macOS launcher for the existing local production application. It deliberately does not embed a second NetworkPilot runtime or copy operator state. The app records the exact checkout from which it was built, validates that checkout and its production build, starts a dedicated `next start` process bound to `127.0.0.1`, and opens `/today` in the default browser.

This keeps one authoritative copy of:

- `.env.local` and its provider limits;
- every SQLite database and journal;
- `data/resumes/`;
- the existing macOS Keychain item `com.networkpilot.gmail-oauth`;
- application source and build output.

The launcher never installs packages, builds source, migrates or seeds a database, changes provider settings, or stops a process it does not own.

## Requirements

- Apple Silicon (`arm64`) Mac running macOS 14 or newer.
- An arm64 Node.js 22 or newer runtime. The launcher checks `/opt/homebrew/bin/node`, `/usr/local/bin/node`, then `PATH`.
- The recorded NetworkPilot checkout must remain available. A different location can be written as one absolute line to `~/Library/Application Support/NetworkPilot Personal/project-root`.
- `npm install` and `npm run build` must already have succeeded in that checkout.

Build the artifact with:

```bash
npm run launcher:build
```

The single distributable is `dist/NetworkPilot-Personal-macOS-arm64.zip`. Extract it, move **NetworkPilot Personal.app** to `/Applications` if desired, and open it normally.

## Local server ownership

The launcher uses `127.0.0.1:38473` by default. It stores only PID, port, project-root, build-ID, and logs under `~/Library/Application Support/NetworkPilot Personal/Launcher/`.

An existing process is reused only when all of these remain true:

1. the recorded PID is alive;
2. its working directory is the exact configured checkout;
3. its command is the Next production server;
4. it listens specifically on `127.0.0.1` at the launcher port;
5. its recorded build ID matches the checkout's current `.next/BUILD_ID`;
6. `/today` passes a loopback health request.

A foreign listener, changed build, missing dependency, missing checkout, invalid Node version/architecture, or unhealthy owned process produces a visible macOS alert and a terminal error. The launcher does not reuse, kill, or replace an unowned listener. Diagnostic output is retained in `~/Library/Application Support/NetworkPilot Personal/Launcher/server.log`.

## Acceptance test

`npm run launcher:test` extracts the exact zip into a fresh temporary installation and invokes the app's real `CFBundleExecutable`. It creates and migrates a separate fictional SQLite database, forces Apollo and Gmail off, and verifies:

- `/today` renders through the real production build;
- the listener is loopback-only;
- a second launch reuses the owned PID;
- a full stop/restart preserves the isolated SQLite setting and resume-storage probe;
- a foreign listener is refused clearly;
- a missing production build fails clearly;
- all real SQLite, WAL, SHM, and resume-file hashes remain unchanged.

The test removes only its own temporary installation and state.

## Signing and Gatekeeper

The build is ad-hoc signed so macOS can verify bundle integrity locally. It is not signed with an Apple Developer ID and is not notarized. `codesign --verify --deep --strict` therefore passes, while `spctl --assess --type execute` rejects the app as an unnotarized download. A quarantined copy may require Dylan to use macOS's normal **Open** confirmation from Finder. Public frictionless distribution requires a Developer ID Application certificate and Apple notarization; neither is part of this local launcher.
