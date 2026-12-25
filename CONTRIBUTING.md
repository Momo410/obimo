# Contribute to Obimo

Found a problem? Open an issue and say which OBS version you have, what you did and what happened. A picture helps. For questions, join us on [Discord](https://discord.gg/h5DkTZNVdM).

What you add is shared under the same license as Obimo, the [GPL 2.0 or later](LICENSE).

**Never share `obimo-connection.js`.** OBS writes it when it loads the script, and it holds your WebSocket password.

## What is where

| File | What it is |
|---|---|
| `obimo.html` | The plugin you see in OBS: markup, layout maths and the connection to OBS |
| `studio.js`, `studio-frame.js`, `studio-sources.js`, `studio-recording.js` | Editing and presets, camera shape, choosing sources, camera file |
| `studio-hotkeys.js` | What every hotkey does, and the sheet to choose the keys. `obimo.lua` hears them |
| `studio-welcome.js`, `studio-wordmark.js` | The first-time welcome, and the handwritten name with the logo (made by `tools/make-logo.py`, also used by the installer and for the logo in `.github/`) |
| `obimo.lua` | The filter that draws the frames, and the hotkeys in OBS |
| `obimo-color.lua` | The camera clean-up filter |
| `studio-setup/` | The installer: `pwsh -File studio-setup/build.ps1`. `node tools/check-setup.cjs pictures` clicks through every screen on a made-up OBS and saves a picture of each |

## Test

Run `npm install` once, then `npm test`. It needs Chrome, Python and an installed OBS, but does not start or change OBS. The checks named `beta-obs`, `displays`, `edges-obs`, `hotkeys-obs` and `live` do talk to a running OBS: never point them at a profile you work in.

## The website

[obimo.aiwithmomo.com](https://obimo.aiwithmomo.com) has its own repository. It takes the logo, fonts, icons, version and installer from here.

## New version

Change the version in `package.json`, `obimo.html`, `obimo.lua`, `obimo-color.lua` and `studio-setup/Setup.cs`. A test checks that they agree.
