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

## Original Followmeow artwork

The preserved historical Cat source and visual specification are credited in
`NOTICE`. Followmeow 0.4 no longer loads separate runtime Cat SVG files.

## Electron toolchain

Distributed applications contain Electron, Chromium, Node.js, and their
component licenses as supplied by the Electron distribution. Dependency source
and license metadata remain available through `package-lock.json` and the
included Electron license files.
