# Third-party notices

## Deskflow

Followmeow was extracted as a standalone application after observing behavior
from the user's Deskflow branch
`subeomlee-microsoft-korean-input-cursor-indicator`.
Followmeow 0.4 synchronizes its Cat-only
vector data and pure motion state from Deskflow tag `v2.0.32`, commit
`6755739860769c57861d2ac964dff03d340056d4`. The Cat's walk and gallop drawings
are now Followmeow's own; the seated idle drawing and motion rules remain
derived.

Reference paths that informed the independently implemented design:

- `src/lib/gui/input/InputIndicatorGeometry.cpp`
- `src/lib/gui/input/InputIndicatorGeometry.h`
- `src/lib/gui/input/MacInputIndicatorCatArtwork.h`
- `src/lib/gui/input/MacInputIndicatorPanel.h`
- `src/lib/gui/input/MacInputIndicatorPanel.mm`
- `src/unittests/gui/input/InputIndicatorGeometryTests.mm`

The Cat implementation is reexpressed in TypeScript and inline SVG. Followmeow
does not embed, link, package, or execute Deskflow's Cocoa, Qt, Objective-C++,
IPC, settings, updater, process-control, or application runtime. It excludes Dog,
Turtle, and Deskflow idle growth. The source project is:

https://github.com/deskflow/deskflow/tree/6755739860769c57861d2ac964dff03d340056d4

Deskflow is GPL-2.0-only WITH LicenseRef-OpenSSL-Exception. Followmeow remains
GPL-2.0-only compatible and includes its full repository license. The exact
revision/path provenance is also recorded under
`artwork/source/deskflow-v2.0.32/`.

Upstream SPDX attribution:

`SPDX-FileCopyrightText: (C) 2026 Deskflow Developers`

`SPDX-License-Identifier: GPL-2.0-only WITH LicenseRef-OpenSSL-Exception`

## "Cat named Maggie" 3D model

The 3D Cat style uses a modified copy of "Cat named Maggie" by
ChamberSu1996 (https://sketchfab.com/3d-models/cat-named-maggie-7a078f6d97c748e3b19a042d71e2f012),
licensed under Creative Commons Attribution 4.0 International
(https://creativecommons.org/licenses/by/4.0/). Changes: some of the cat's
meshes only, resized textures recoloured to a white coat, the eyes closed into
smooth sockets with the app's own painted eyes, a reshaped face with a painted
nose and mouth, a fuller body, larger head, a shorter
and thicker tail, a long coat of strands rooted on the skin with short fur over
the face and hair on the ears, a finer tail rig, a steadier walk and a sitting
pose fitted from the author's static sitting model. Source, checksum and the
full list of changes are under `artwork/source/maggie-cat/`. The author does not
endorse Followmeow.

## Original Followmeow artwork

The preserved historical Cat source and visual specification are credited in
`NOTICE`. Followmeow 0.4 no longer loads separate runtime Cat SVG files.

## Signed distance functions

The realistic style's ray marcher (`src/renderer/photo-renderer.ts`) uses the
round cone and triangle distance functions published by Inigo Quilez
(https://iquilezles.org/articles/distfunctions/) under the MIT license:

> Copyright (c) Inigo Quilez
>
> Permission is hereby granted, free of charge, to any person obtaining a copy of
> this software and associated documentation files (the "Software"), to deal in
> the Software without restriction, including without limitation the rights to
> use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies
> of the Software, and to permit persons to whom the Software is furnished to do
> so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all
> copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
> IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
> FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
> AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
> LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
> OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
> SOFTWARE.

## Electron toolchain

Distributed applications contain Electron, Chromium, Node.js, and their
component licenses as supplied by the Electron distribution. Dependency source
and license metadata remain available through `package-lock.json` and the
included Electron license files.
