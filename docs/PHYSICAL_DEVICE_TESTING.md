# Physical phone installation and offline verification

Automated browser tests and desktop mobile emulation cannot confirm behaviour on a real phone. Complete this checklist on at least one current iPhone and one Android phone before describing physical-device support as verified.

## Before testing

- Deploy the latest successful GitHub Actions build.
- Use the public HTTPS GitHub Pages URL.
- Use fictional test data only; do not enter real financial information.
- Record phone model, OS version, browser version, date, and test result.
- Start online with a stable connection.

## Android (Chrome)

1. Open Ledger in Chrome and wait for the full app to load.
2. Open Chrome's menu and choose **Install app** or **Add to Home screen**, depending on the available option.
3. Confirm the icon and app name, then launch from the home screen.
4. Check standalone display and verify navigation, forms, dialogs, charts, and bottom navigation fit the screen.
5. Add a fictional test transaction, reload, and confirm it remains.
6. Close the app, enable airplane mode, reopen it from the icon, and confirm the previously loaded app and test data are available.
7. While offline, confirm cloud backup actions report that a connection is needed and do not claim a backup succeeded.
8. Restore connectivity, reopen Ledger, and confirm normal loading and local data persistence.
9. After a new version is deployed, revisit online, close and reopen, and confirm the new version is eventually loaded.

## iPhone (Safari)

1. Open Ledger in Safari and wait for the full app to load.
2. Use **Share → Add to Home Screen**.
3. Launch Ledger from the new home-screen icon.
4. Repeat the layout, fictional transaction, reload, offline reopen, cloud-unavailable, reconnect, and update checks from the Android section.
5. Check safe-area spacing around the status bar and bottom home indicator. Verify dialogs remain usable with the on-screen keyboard open.

## Record results

| Check | Result | Notes |
| --- | --- | --- |
| Install/add to home screen | | |
| Standalone launch and icon | | |
| Layout and navigation | | |
| Forms and keyboard | | |
| Local data survives reload | | |
| Previously loaded app opens offline | | |
| Cloud actions correctly require network | | |
| Reconnect and update | | |

Use Pass, Fail, or Not applicable for each result and include a short note.

## Expected limitations

- The first visit and first install require an internet connection.
- Offline use depends on the service worker having successfully cached the app shell and static assets during an earlier online visit.
- Cloud sign-in and cloud backup/restore need connectivity.
- Browser storage can be cleared or evicted. Keep an export backup.
- iOS and Android installation prompts and service-worker lifecycle behaviour can differ by OS/browser version.

Do not mark physical-device verification complete based only on Playwright, desktop responsive mode, or an emulator.
