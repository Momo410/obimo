<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/obimo-dark.svg">
    <img src=".github/obimo-light.svg" alt="Obimo: webcam frames, layouts and mouse zoom for OBS Studio" width="420">
  </picture>
</h1>

<p align="center"><b>Webcam frames, layouts, borders, styles, moving backgrounds and mouse zoom for OBS Studio.</b><br>Free and open source, for Windows. Made for tutorials, demos, online courses and live streams.</p>

<h3 align="center"><a href="https://obimo.aiwithmomo.com">Download for Windows</a></h3>

<p align="center">
  <a href="https://discord.gg/h5DkTZNVdM"><img src="https://img.shields.io/badge/Discord-get%20help-5865F2?logo=discord&logoColor=white" alt="Get help on Discord"></a>
  <a href="https://obimo.aiwithmomo.com"><img src="https://img.shields.io/badge/Website-try%20it%20live-f2364f" alt="The Obimo website, with a live copy of the plugin"></a>
  <img src="https://img.shields.io/badge/OBS-33-444?logo=obsstudio&logoColor=white" alt="Made for OBS 33">
  <img src="https://img.shields.io/badge/Windows-10%20%7C%2011-444" alt="Windows 10 and 11">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-GPL--2.0-444" alt="GPL 2.0 license"></a>
</p>

<p align="center">
  <a href="#what-people-use-it-for">Use cases</a> · <a href="#install">Install</a> · <a href="#everything-you-can-change">Features</a> · <a href="#obs-guides">Guides</a> · <a href="#questions">Questions</a> · <a href="#help-and-support">Help</a> · <a href="CONTRIBUTING.md">Contribute</a>
</p>

![The same screen and webcam, first in plain OBS, then with Obimo: a soft frame, a round camera and a colorful background](.github/before-after.webp)

## What is Obimo?

**Obimo is a free, open source plugin for OBS Studio on Windows.** It puts your screen in a soft frame, your webcam next to it or on top, and a background behind both. It zooms in where you click, and hotkeys change the layout while you record.

Everything is drawn live inside OBS, so your recording or stream already looks edited when you press stop. It is for people who show things on a screen: teachers, developers, streamers and anyone who makes tutorials.

You say it **oh-BEE-mo**, and the red one is Peek. [Try it in your browser](https://obimo.aiwithmomo.com/#try), without installing anything.

## How it works

1. **Choose** your camera and your screen.
2. **Click** a layout and drag things where you want them.
3. **Record** or go live. What you see is what you get.

![The Obimo plugin with handwritten notes: what you see is what you record, one click changes the whole layout, nine pages, nine places for the camera](.github/tour.webp)

## Why Obimo

| | Just OBS | Editing afterwards | Obimo |
|---|---|---|---|
| Frames, shadows, backgrounds | Build them yourself | Yes | **One click** |
| Works in a live stream | Yes | No | **Yes** |
| Ready when you stop recording | Yes | No, edit and export first | **Yes** |
| A second app to learn | No | Yes | **No** |

- **Your scene is safe.** One switch turns Obimo on or off in a scene. Your own items are only hidden while it is on.
- **Private.** It runs on your PC, needs no account and sends nothing about you. Once a day it asks GitHub if there is a newer version, or the Obimo website if GitHub does not answer.

## What people use it for

| You make | Layout | What helps |
|---|---|---|
| **Quick talks and small demos** | Camera only, then Bubble | Talk, show the thing, stop. It already looks good, without another app |
| **Tutorials and software demos** | Bubble or Split | Follow mouse and click rings, so people see where you click |
| **Online courses and lessons** | Presenter | Your face stays big next to the slides. Save it as a preset, so every lesson looks the same |
| **Coding videos** | Sidebar | The webcam sits next to the code, not on top of it. Zoom in on one line with a hotkey |
| **Live streams** | Split | A moving background and the Snake border. Switch to Camera only when you just talk |
| **Talking to the camera** | Camera only | Fix my light makes a dark room bright |
| **Short clips to cut later** | Any | Save the webcam as its own video at the same time |

Pictures and settings for each one are on the page with [OBS use cases](https://obimo.aiwithmomo.com/obs-use-cases).

## Install

You need Windows and [OBS](https://obsproject.com). Obimo is made for OBS 33. Versions 31 and 32 may work but are not tested. Mac and Linux are not supported.

**With the installer:** download `Obimo-Setup.exe` from [obimo.aiwithmomo.com](https://obimo.aiwithmomo.com), open it and follow the three steps. It finds OBS, helps you close it, puts Obimo in and opens OBS again. Can't see it? Choose **Docks → Obimo**. [More about the installer](studio-setup/README.md).

**By hand:**

1. Put this folder somewhere it can stay, for example in Documents.
2. In OBS: **Tools → Scripts → +** and pick `obimo.lua` and `obimo-color.lua`. Load each one once.
3. Click `obimo.lua` in that window and copy the **Obimo address**. Then **Docks → Custom Browser Docks**, type `Obimo`, paste the address, Apply.
4. The installer turns on the OBS WebSocket server, with a password, so Obimo connects by itself. If it still asks for it, turn on **Tools → WebSocket Server Settings → Enable WebSocket server** and keep authentication on. Obimo notices by itself.

The first time, a short welcome shows the three steps. Then choose your camera and your screen and press **Set up Studio**. To see the welcome again: **Sources → Show the welcome again**.

**Just looking?** Download this folder and open `preview.html`. It works without OBS.

## Everything you can change

The plugin has nine pages, one icon each:

[Layout](#layout) · [Camera](#camera) · [Color](#color) · [Background](#background) · [Border](#border) · [Shadow](#shadow) · [Style](#style) · [Mouse](#mouse) · [Corners](#corners)

![The Obimo plugin going through its nine layouts](.github/obimo.webp)

### Layout

Where your screen and your camera sit. Nine to choose from:

![Bubble, Perspective, Split, Camera only, Screen only, Presenter, Fabric, Sidebar and Stack](.github/layouts.webp)

**Presenter** has three versions. In Overlap, your screen sits a little over your camera:

![The Presenter layout: Side, Overlap and Full](.github/presenter.webp)

**Perspective** turns your screen and camera towards each other, on the left or on the right:

![The Perspective layout with the camera on the left and on the right](.github/perspective.webp)

**The other layouts** have their own versions too:

![Versions of Split, Fabric, Sidebar, Stack, Bubble, Screen only and Camera only](.github/versions.webp)

**Small, Medium and Large.** They work in every layout. The camera grows and the screen makes room, and each layout remembers its own size:

![Perspective, Split and Sidebar, each with a small, a medium and a large camera](.github/sizes.webp)

**Place and angle.** Click one of nine places or drag the camera, and set any size and angle:

![The camera jumps between nine places, then changes its size and angle](.github/places.webp)

**Camera shape.** Six shapes. You set how round Rounded is:

![Webcam shapes in OBS: Circle, Rounded, Rectangle, Square, Squircle and Capsule](.github/shapes.webp)

**Camera ratio.** From wide to tall:

![Webcam ratios in OBS: 16:9, 3:2, 4:3, 1:1, 4:5, 3:4, 2:3 and 9:16](.github/ratios.webp)

### Camera

Zoom in and out until your face sits right. You don't have to move the real webcam.

![The webcam in OBS at 1, 1.25, 1.5 and 2 times zoom](.github/zoom.webp)

- Drag the picture to move it, scroll to zoom, or mirror it
- Save the camera as its own video at the same time, to cut it later

### Color

Fix your light first, then add a filter if you like one.

![The Color page with Fix my light and the filters](.github/color.webp)

- **Fix my light:** ready-made fixes for soft light, cool LEDs, a dim room and more
- Tune it yourself: brightness, shadows, noise, skin, contrast, saturation and warmth
- Save your own fix and use it again

### Background

What you see behind the frames. Three **moving backgrounds** come with Obimo. They loop without a visible cut:

![Three moving video backgrounds in OBS: Iris, Lagoon and Dune](.github/moving.webp)

Or a gradient, one color, or your own screen, blurred:

![Background kinds in OBS: a gradient, one color and your own screen, blurred](.github/kinds.webp)

- Use your own picture or video
- Want more? Make a moving background in [Gradient Studio](https://gradient.aiwithmomo.com/). It is free and saves looping videos you can use here

### Border

The line around your screen and webcam. You choose how thick it is and its color.

![Webcam borders in OBS: None, Clear rim, Solid, Snake, Glass and your own color](.github/borders.webp)

The **Snake** is a light that runs around the edge.

### Shadow

A shadow lifts the frame off the background. You choose how strong, how soft, how far and which color.

![Webcam shadows in OBS: None, Subtle, Soft, Lift, Diffuse, Deep, Hard and your own color](.github/shadows.webp)

### Style

**One style for your screen, another for your camera.** Choose **Style for: Screen** or **Camera** at the top of Border, Shadow or Style, and change only that one. Here the screen has the first style and the camera the second:

![The screen and the webcam with different borders and shadows: Solid and Clear rim, Glass and Snake, Deep shadow and Solid](.github/own-styles.webp)

No time? A style sets the border and the shadow together. There are 20, shown here on backgrounds that come with Obimo:

![All 20 webcam frame styles, from None and Soft to Bold and Snake](.github/styles.webp)

### Mouse

People see where you click, and the picture zooms in to where you work.

![The pointer clicks, a ring appears, and the picture zooms in and follows the mouse](.github/mouse.webp)

- **Follow mouse:** always, only after a click, or off
- **Click rings:** in your color and size
- **Pointer:** arrow, dot, target, or your own picture. You can add a trail
- **Layout motion:** how one layout moves into the next, from gentle to bouncy

![Mouse pointers for OBS with a click ring: Arrow, Dot and Target](.github/pointers.webp)

### Corners

From sharp to very round. This is one corner, close up:

![Rounded webcam corners in OBS: Square, Compact, Round, Mac, Squircle and your own size](.github/corners.webp)

Each corner can also have its own size.

### Presets

Make a picture once, for example for your YouTube intro, and get it back with one click:

1. Press **New preset** on the Layout page
2. Go through the pages and choose what you like. **Cancel** brings your old picture back
3. Give it a name and save it

A preset keeps every setting: layout, camera shape, zoom, colors, background, borders, shadows, mouse and corners. Press **Save** to keep what you see right now. Presets with a star are always one click away.

![Three presets, My tutorials, Live stream and Online course, and a new one called YouTube intro](.github/presets.webp)

Presets are kept inside OBS on this PC. Clearing the browser data of OBS deletes them.

Made a mistake? Undo and Redo are above the picture.

### Hotkeys

Change the picture without touching Obimo. The keys work in every app while OBS is open, also in the middle of a recording.

![The Hotkeys sheet next to the picture: every layout has its own key](.github/hotkeys.webp)

Click the keyboard icon at the top and press **Use starter keys**, or click **Add key** and press your own:

| Starter key | What it does |
|---|---|
| Ctrl + Alt + **1** to **9** | One key for each layout |
| Ctrl + Alt + **N** | Next layout |
| Ctrl + Alt + **M** | Only me |
| Ctrl + Alt + **H** | Hide my webcam |
| Ctrl + Alt + **Z** | Zoom to the mouse |
| Ctrl + Alt + **C** | Webcam to the next corner |
| Ctrl + Alt + **S** | Webcam small, medium or large |
| Ctrl + Alt + **B** | Next background |

- **Tap or hold:** tap Only me, Hide my webcam or Zoom to switch, and tap again to go back. Hold the key to peek: it goes back when you let go
- **Presets:** your first six presets with a star can have a key too
- The same keys are in OBS under **Settings → Hotkeys**, next to the ones for recording and streaming
- Keep Obimo open in OBS. It can sit behind another tab, but the keys need it

## Good to know when you use it

- The switch above the picture turns the Studio on or off in the current scene. Your own items are only hidden while it is on, and come back when you switch it off.
- Drag the screen or the camera. Drag a corner dot to resize. Arrow keys nudge.
- Tried too much? Every page has its own **Reset**.
- **Record my camera too** needs the [Source Record](https://obsproject.com/forum/resources/source-record.1285/) plugin and offers NVIDIA, AMD, Intel and x264 encoding.

## Remove

Switch the Studio off in your scenes first, then remove Obimo in **Windows Settings → Apps → Installed apps**, or run the installer again and press Remove. If you installed by hand, delete the scenes that start with `Studio: ` and take the two scripts and the dock out of OBS.

## OBS guides

Step by step, with the way in plain OBS and the way in Obimo:

- [How to make your webcam a circle in OBS](https://obimo.aiwithmomo.com/circle-webcam-obs)
- [How to zoom in and follow the mouse in OBS](https://obimo.aiwithmomo.com/obs-zoom-follow-mouse)
- [How to record your screen and webcam in OBS](https://obimo.aiwithmomo.com/record-screen-and-webcam-obs)
- [How to add a border to your webcam in OBS](https://obimo.aiwithmomo.com/webcam-border-obs)
- [How to round your webcam corners in OBS](https://obimo.aiwithmomo.com/rounded-webcam-corners-obs)

## Questions

### How do I make my webcam a circle in OBS?

Click the **Bubble** layout, or open **Layout** and set the shape to Circle. You can drag the round webcam anywhere. Without Obimo you need a mask picture and the Image Mask/Blend filter.

### How do I get rounded webcam corners in OBS?

Open **Corners** in Obimo and choose Compact, Round, Mac or Squircle, or set your own size. You don't need to draw a mask.

### How do I zoom in on the mouse in OBS?

Open **Mouse** and set **Follow mouse** to After clicks or Always. The picture then zooms in to where you work. You choose how far and how fast.

### Can I change my webcam layout with a hotkey in OBS?

Yes. Click the keyboard icon in Obimo and press **Use starter keys**. Then Ctrl + Alt + 1 to 9 switches between the nine layouts, in any app.

### Can I use a moving background in OBS?

Yes. Choose Iris, Lagoon or Dune, or add your own video. It plays behind your screen and webcam, in recordings and in live streams.

### Is there something like Screen Studio for OBS on Windows?

Obimo gives OBS soft frames, backgrounds, webcam layouts and a zoom that follows the mouse. The difference: it happens live, while you record. Obimo has no timeline and does not edit a finished video.

### Is Obimo free?

Yes. Obimo is free and open source, needs no account and adds no watermark.

### Does it work on Mac or Linux?

No, only on Windows 10 and 11.

### Does it change my OBS scenes?

Your own items are only hidden while Obimo is on in a scene, and they come back when you switch it off.

### Obimo is a white box. What can I do?

Then OBS could not start its built-in browser. This can happen when OBS is open twice, or when an old OBS is still running in the background. Close every OBS, also the small icon next to the clock, and open it once. If it stays white, restart your PC.

### I only see my face, not my screen. Why?

If your face fills the whole picture, Obimo is not set up yet or a camera lies on top of it. Press Set up Studio first. From version 6.9.2 on, Obimo hides it by itself. If your face is in its frame but the screen is missing, click the screen name in Obimo and choose your screen again.

## Help and support

[![Join the Discord](https://img.shields.io/badge/Join%20the%20Discord-5865F2?style=for-the-badge&logo=discord&logoColor=white)](https://discord.gg/h5DkTZNVdM)

Ask questions, show what you made and share ideas on [Discord](https://discord.gg/h5DkTZNVdM). Found a bug? Open an issue.

Try this first:

- **Obimo asks to turn on the WebSocket server:** do step 4. No restart needed.
- **Obimo says "Studio is paused":** OBS keeps scripts per scene collection. Switch back, or press the button in Obimo to use it here.
- **You moved the folder:** do steps 2 and 3 again.
- **The picture is broken:** make sure only one copy of the Studio scripts is loaded.

**Want to help Obimo?** Tell a friend or show it in a video.

<!-- Donations: put the link here and in .github/FUNDING.yml. GitHub then shows a Sponsor button. -->

## Contribute

Ideas and fixes are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) shows which file does what and how to test.

## License

Obimo is open source under the [GPL 2.0 or later](LICENSE), the same license as OBS. Copyright © 2026 Momo.

In short: you can use it for anything, also for paid work, and your videos are yours. You can change it and share it. If you share your own version, share its code under the same license. The name Obimo and the logo are not part of the license, so give your version its own.

The handwriting is [Excalifont](excalifont-license.txt), the text in the plugin is [Geist](geist-license.txt) and the icons are from [Lucide](LUCIDE-LICENSE.txt). They have their own open licenses.

Until version 6.2 Obimo was called EasyCam Studio. The installer brings presets and scenes over.
