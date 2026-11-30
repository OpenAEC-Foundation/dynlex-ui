# Coordinate drawing

Import `ui/vector_recording.dl` to record portable geometry without a window.
The same commands draw into an ordinary UI frame supplied by a canvas callback.

```dynlex
set canvas to a UI vector canvas sized 120 by 16
set frame to the UI frame of canvas
use vertex color red 245, green 183 and blue 60 in frame
loop x from 0 to 10:
    draw a square at x 12 * x y 0 with width 10 and height 10 on frame
set picture to the UI vector drawing taken from canvas
close UI vector canvas canvas
```

Replace `a square` with `a circle` or `a triangle`; coordinates specify the
top-left corner of the bounding box. Unequal circle dimensions produce an
ellipse. `a rectangle` is another spelling for `a square`. Both `x 10 y 0` and
`x 10 and y 0` are accepted.

Taking a drawing transfers its vertices to the caller and empties the canvas.
The canvas can then record another drawing. Release the returned picture with
`release UI vector drawing (the address of picture)` after using it. Existing
callback-based vector recordings use this same canvas and renderer.
