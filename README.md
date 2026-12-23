# DynLex UI

One DynLex UI engine for native windows and browser canvases. Immutable section
descriptions define the interface; instances hold values and callbacks. Layout,
SVG icon placement, antialiased geometry, transitions, hit testing, text selection,
single-line editing and redraw decisions are shared DynLex code.

The native adapter submits to Vulkan through DynLex's graphics library. The browser
adapter submits the same vertices to WebGPU or WebGL2. JavaScript supplies browser services:
GPU resources, fonts and SVG coverage, clipboard, event normalization and scheduling.
The browser ships ahead-of-time application WebAssembly, without the compiler.
The HTML page contains the canvas host; an invisible input bridge receives OS text
and IME events. Application UI needs no HTML or CSS.

## Try it

Use a built checkout of DynLex local master.
From this checkout, with the built compiler checkout at `../dynlex`:

```sh
python3 scripts/build.py ribbon --dynlex ../dynlex
python3 -m http.server --directory dist/ribbon 8000
```

To package an application from another source file, use `--entry path/to/app.dl`
in place of the example name. By default the build produces a browser application.
`--target native` builds a desktop executable from the same source. `--output`
chooses the output location.

Visit `http://localhost:8000` in your normal browser. The host prefers WebGPU when
it can acquire a device; otherwise it selects WebGL2 before creating any surfaces.
The selection and shader-program services are shared with the DynLex homepage and
IDE through `web/graphics-backend.js`, copied from the DynLex checkout by the build.
Both transports consume the same geometry, clipping and coverage masks, with
linear-light blending and sRGB presentation. Rendering failures after selection
are reported rather than triggering a backend switch. WebGPU requires a secure
context (localhost or HTTPS); WebGL2 also supports browsers without the WebGPU API.
Build `snake` or `text` instead of `ribbon` for the game or selection/editor demo.

For native:

```sh
python3 scripts/build.py ribbon --dynlex ../dynlex --target native
./build/ribbon.out
```

Native executables select fonts on the machine where they run. Native dependencies
include Vulkan, GLFW and FreeType, plus Fontconfig on Linux.
Native pictures additionally use the GdkPixbuf 2 image codecs and GLib runtime.
Install loaders for the formats your application uses; the image tests exercise
PNG, WebP, SVG and JPEG. The decoder modules load when a picture is first used.

## Games and visual studies

The [game examples](examples/games/README.md) include classic cube Geometry Dash,
LEXI-8 Breakout, five shader studies, a color cube, city flyover and typography.
Snake remains in `examples/snake`. Build and launch any native example from any
directory with absolute checkout paths:

```sh
python3 /home/jan/Documents/Github/dynlex-ui/scripts/play_game.py geometry --dynlex /home/jan/Documents/Github/dynlex
```

Use `breakout`, `snake`, `shaders`, `mandelbrot`, `plasma`, `event-horizon`, `cube`,
`city` or `typography` in place of `geometry`. Gameplay, UI input and painting use
the shared UI engine; custom SPIR-V shaders and 3D scenes use the native adapter.

## Authoring

In the VS Code Libraries panel, add DynLex UI with the import name `ui`.

```dl
import ui/window.dl

window Hello window:
    label "Hello from DynLex UI!"

set instance to an instance of Hello window
run instance
```

The declaration is static data. `run instance` takes ownership and opens a desktop
window for native builds or a canvas for browser builds. The instance and view
are released when the window closes. The declared window name sets the desktop
title bar and browser tab title. Add a `heading` to show a heading in the content.
Leave the body empty for a blank window. The default initial desktop size is
800 by 600 pixels. The window's `style:` section accepts an initial size and
independent regular and bold font settings.

```dl
window Reading room:
    label "Welcome."
    style:
        the window opens at 960 by 640 pixels
        the regular font is "Georgia"
        the bold font is "Georgia"
```

The regular and bold roles use the platform UI font by default. DynLex UI
ships without font files. A font name
selects a system family. An unavailable family uses the platform default for that
role. Applications that supply their own font files can use
`the regular font file is "fonts/Reading-Regular.ttf"` and
`the bold font file is "fonts/Reading-Bold.ttf"`. Relative file paths use the
application's working directory. A missing or unreadable explicit file reports
an error.

Custom drawing or input setup can access the view through `the window view of
instance`. App code can call `request close of this window` in a window callback.
For separately allocated application state, `run instance with cleanup` takes a
callback that receives the view before the library releases it.
See
[the ribbon interface](examples/ribbon/interface.dl), [the text example](examples/text),
and [section authoring](docs/sections.md). [Responsive documents](docs/documents.md)
cover appearances, rich paragraphs, editors and tab groups. [Choice models](docs/choices.md)
bind application collections to the same dropdowns, using stable identities and
owning labels. [Shader surfaces](docs/shaders.md)
cover typed vertex streams, instanced draw records and the shared driver API.
[Scene geometry](docs/scenes.md) shares indexed mesh primitives, camera matrices,
label projection and picking.
The Ribbon, Snake, and Text demos each use the same entry point on both targets.

A view paints on first use, changes, resize or an active transition. Native windows
wait for events while idle; browser canvases stop requesting animation frames.
Transitions snap to their destination and stop. All queued inputs are processed,
including a press/release pair received before the next paint.
Pointer-button events share native identities on both platforms: primary is 0,
secondary is 1 and middle is 2. Input kind 2 encodes `button * 2 + pressed` in its
key; observers can use secondary and middle drags without activating controls.

Text selection and editing use UTF-8 scalar boundaries and measured advances on
both platforms. Clipboard copy/cut/paste and browser IME composition are supported.
The shared renderer positions native text input at the active caret. Browser IME
composition works in single-line fields, plain multiline text areas and source editors, with commit,
cancellation and undo; read-only content does not activate the text input bridge.
Documents also support responsive fields, switches, choice lists, rich paragraphs,
source-anchored selection, multiline editing and undo/redo.
Use `show line numbers` in a multiline control's appearance to add a gutter.
Clicking a number selects the entire source line, including any wrapped rows.
Add `show code structure` for indentation guides and folding. Use `follow output`
for a log that follows new text while the scrollbar is at the bottom. Both
styles provide a draggable scrollbar and respect reduced motion. The rule
`fill viewport leaving 240` sets the height to the viewport height minus 240
pixels, subject to the control's minimum height.
The code editor, source panes and language-service integration live in [dynlex-ide](https://github.com/OpenAEC-Foundation/dynlex-ide).

Host capabilities use `ui/services.dl`. Applications receive a `UI service provider`
separately from their renderer; immediate calls, asynchronous requests and
cancellation carry its context and the target view. The browser adapter supplies
`the browser UI service provider`, with replies delivered through the shared
input queue.
Window dimensions, font sizes and shader operation arguments share checked
32-bit driver conversion. Wider public integers retain their values when they
fit; out-of-range values fail before conversion.
Grapheme-cluster navigation, bidirectional editing and a
screen-reader semantic tree are not implemented. Native glyph coverage comes from the chosen font; browsers may use their platform
font fallback for missing glyphs. Browser font masks are clipped before rasterization,
so long fields do not allocate textures as wide as their entire contents.

## Graphs and drawings

Import `ui/graph.dl` in a UI project. Create the graph once, keep it in
your application state and paint it in a canvas callback. See the runnable
[readings example](examples/graphs/main.dl) and its [canvas](examples/graphs/chart.dl).

```dynlex
set chart to a line graph
add 8 to graph chart labeled "Mon"
add 14 to graph chart labeled "Tue"
add 10 to graph chart labeled "Wed"
```

In the paint callback use `draw graph chart on this canvas`. Free the graph
when the application releases it. For columns, use `a column graph`. For
free drawing, start with `a graph drawing` and add shapes. The same calls
can annotate a graph. Coordinates are fractions of the plot measured from
the top left. Dot radii use pixels.

```dynlex
set ink to graph ink 47 157 219
draw graph box at 0.1 0.3 sized 0.2 0.4 in ink on chart
draw graph line from 0.3 0.5 to 0.7 0.5 in ink on chart
draw graph dot at 0.7 0.5 with radius 5.0 in ink on chart
draw graph text "Target" at 0.72 0.5 in ink on chart
```

Column charts can show a reference level and a pair of connected columns.
Each annotation uses zero-based column indices and follows the data scale.

```dynlex
set chart to a column graph
add 8 to graph chart labeled "Mon"
add 14 to graph chart labeled "Tue"
mark graph column 0 labeled "Goal" in (graph ink 255 174 47) on chart
connect graph columns 0 and 1 labeled "8 < 14" in (graph ink 49 173 247) on chart
```

The drawing descriptions come from `lib/graph.dl`. A debugger view can
produce the same drawings without importing a windowing system. For custom
interaction, `draw UI graph` returns the bounds between sample centers. Pass those
bounds and the point count to `the UI graph sample at` to locate a sample.

## Tests

Import `testing/driver.dl` in UI test programs to use `the test UI driver`. It
records drawn text, clipboard data, cursor changes, paint counts and image
lifetimes. Tests create ordinary views and queue ordinary UI input, without
opening platform windows. The SDK includes this test adapter.

```sh
python3 scripts/test.py --dynlex ../dynlex
python3 scripts/test.py --dynlex /absolute/path/to/dynlex --case shared/text_popovers
python3 scripts/test.py --dynlex ../dynlex --native --browser
```

Shared fixtures run at `-O0` and `-O2`. Native checks exercise the actual ribbon,
Snake, table window and editor on private Xvfb displays. Browser checks use a
separate Chrome profiles on Xvfb with software GPU drivers. Each demo runs with
WebGPU, with an exposed WebGPU API returning no adapter, and with no WebGPU API.
Checks capture nonblank screenshots, interact with the canvas, check that idle
paint counts stay fixed, and verify blending, mask upload and clipping pixels on
both transports. Software-driver flags are confined to these isolated tests.
These checks require Node 22+, Chrome, X11 and `xvfb-run` in addition to the compiler.
They never use the desktop display or an existing browser profile.

`ui/` contains the shared engine; `platform/` contains adapters; `assets/` contains
licensed SVG sources. Regenerate icons with
`python3 scripts/generate_ui_icons.py` and verify with `scripts/test_ui_svg.py`.
