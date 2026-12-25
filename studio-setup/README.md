# Installing Obimo

`Obimo-Setup.exe` is one file with everything inside. It needs no administrator rights. OBS 33 is the tested version, 31 and 32 get a note, older ones are asked to update.

The window looks at your PC by itself and always shows the one thing to do next:

1. **OBS.** Not there, too old or never opened? The button takes you to it, and the window goes on when it is done.
2. **Close OBS.** Press the button, or close it yourself. OBS asks first if you are still recording.
3. **Install.** Use the scenes you have now, or a new, empty set. If an older Obimo is in your scenes, only the new set is offered.

Then press **Open OBS**, choose your camera and screen, and press **Set up Studio**.

- **Update:** run the new file. Your scenes and presets stay.
- **Remove:** Windows Settings → Apps → Installed apps → Obimo, or run the file again and press Remove. Switch Obimo off in your scenes first, or your own items stay hidden there. Setup warns you about this.
- **Remote control:** Setup turns on the OBS WebSocket server, with a password, if it was off. Remove turns it off again, but only if Setup turned it on.
- **Windows shows a warning:** the file is not signed yet, so Windows does not know it. Choose **More info → Run anyway** only if you got the file from us.

## For developers

- **Build:** `pwsh -File studio-setup/build.ps1`, the file lands in `dist/`.
- **Test:** `npm test` builds it and clicks through every screen on a made-up OBS in a temporary folder. `node tools/check-setup.cjs some-folder` also keeps a picture of every screen. `/selftest` checks only the file work.
- **What it changes:** the dock in `user.ini`, two scripts in the chosen scene collection, the WebSocket setting, its own folder `plugin_config/obimo`, and its line in the list of installed apps. It keeps a copy of the scene file and `user.ini` in `obimo-backups` first. If something goes wrong it puts everything back.
- Never share `obimo-connection.js` or the `obimo-backups` folder.

Implementation references include the [OBS launch options](https://obsproject.com/kb/launch-parameters), [OBS 33 browser dock loader](https://github.com/obsproject/obs-studio/blob/33.0.3/frontend/widgets/OBSBasic_Browser.cpp) and [Microsoft file replacement API](https://learn.microsoft.com/en-us/dotnet/api/system.io.file.replace).
