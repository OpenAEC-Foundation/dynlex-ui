# Coordinate drawing

Import `ui/vector_recording.dl` to record portable geometry without a window.
The same commands draw into an ordinary UI frame supplied by a canvas callback.

```dynlex
set canvas to a UI vector canvas sized 120 by 16
set frame to the UI frame of canvas
use vertex color red 245, green 183 and blue 60 in frame
loop x from 0 to 10:
    draw a square at x 12 * x y 0 with side 10 on frame
set picture to the UI vector drawing taken from canvas
close UI vector canvas canvas
```

Use `with diameter 10` for a circle. Coordinates specify the top-left corner
of the bounding box. The two-axis form `with width 10 and height 14` draws a
rectangle, ellipse, or triangle according to the shape. Both `x 10 y 0` and
`x 10 and y 0` are accepted.

Taking a drawing transfers its vertices to the caller and empties the canvas.
The canvas can then record another drawing. Release the returned picture with
`release UI vector drawing (the address of picture)` after using it. Existing
callback-based vector recordings use this same canvas and renderer.

## Native 3D painting

Import `ui/native.dl` for native immediate drawing. Within a canvas callback,
pass a drawing function to the scoped 3D operation:

```dynlex
when painting the "Scene" canvas:
    paint a native UI canvas this canvas in 3D with 65.0 degrees from 0.1 to 100.0 using (the function named "draw the scene on $")
```

The drawing function receives a pointer to a `UI canvas frame`. The scope
uses the canvas's framebuffer viewport, clears depth inside its clip, and
sets a perspective projection from its aspect ratio. It restores the
previous viewport, clipping, transforms, and drawing state on return.
The [color cube example](../examples/games/basic_cube.dl) uses this scope.
Browser shader programs use depth attachments in their
[shader passes](shaders.md). `the UI canvas pixel viewport of this canvas`
and `the UI canvas aspect of this canvas` work in either layout backend.
