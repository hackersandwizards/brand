# iPhone Duo backgrounds: how to build them

State on 19.12.2026. `applications/backgrounds/` holds files for iPhone, iPad, MacBook, Studio
Display and calls, none for the iPhone Duo. Set on the Duo, the iPhone file puts the lockup across
the widgets and the icon rows of the unfolded Home Screen, and on the folded outer display it does
not show at all.

## What the Duo does with a wallpaper

- **Two displays, one shape.** Outer 1398 × 2034 px at 460 ppi (5.4"), inner 1878 × 2670 px at
  430 ppi (7.6"), from Apple's specs page. Apple's press release says both "share the same aspect
  ratio": the inner display in landscape is the outer display turned by 90 degrees (1.42 : 1 against
  1 : 1.45).
- **Points.** Third-party Xcode simulator readings, not in Apple's docs: outer 466 × 678 pt,
  inner 951 × 669 pt landscape, both at @3x, so the inner display renders 2853 × 2007 px and is
  downsampled to the panel. Apple's own Duo stock wallpapers, extracted from the simulator, measure
  2853 × 2007 px (reported by the researcher from the PNG headers, not stated on the article page).
- **One wallpaper for both displays.** iOS 27 keeps one wallpaper and crops it per display and
  orientation; there is no separate slot for the outer display. Lock Screen and Home Screen can
  differ ("Customize Home Screen"), and that pair applies to both displays. How iOS crops the outer
  display from a landscape file is reported three ways by third parties (centre strip, right
  half, framing kept per pose). No Apple source settles it.
- **Layout.** Unfolded landscape: Today View on the left half, Home Screen page on the right, Dock
  vertical at the right edge, status and Dynamic Island top right. Unfolded portrait: Dock at the
  bottom. Folded: one page, Dock vertical on the right. Lock Screen controls sit at the side.
- **Fold and camera.** The crease runs down the middle of the inner display in landscape; reviews
  find it most visible on dark grounds in bright light. The inner camera sits under the display in
  the upper right half and shows faintly over dark flat grounds.

## Options

**A: ground only, Lock and Home.** One file, 2853 × 2007 px, the Night ground of the dark files
(night-2 to night, teal glow top left, purple glow bottom right) without the lockup. Any crop iOS
picks works, and widgets and icons stay clear. The Duo then carries no h&w mark.

**B: lockup on the Lock Screen, ground only on the Home Screen.** The same ground, the lockup
placed where the Lock Screen leaves room in every pose, the Home Screen set to the ground alone.
The mark shows where nothing covers it; the Home Screen stays calm. The lockup's place needs one
round of Lock Screen screenshots on the Duo (folded, unfolded landscape, unfolded portrait), as the
iPad files did, since iOS's crop is not documented. The lockup stays off the fold line in the middle
of the inner display.

**C: lockup on the Home Screen too.** A small lockup in the band under the last icon row. That band
is about 70 pt high unfolded and depends on the widgets and pages set, and the unfolded portrait and
folded layouts put the Dock or icons elsewhere: several measuring rounds and a file that still
breaks when the Home Screen changes.

Recommended: B. It keeps the mark on the screen others see first and leaves the Home Screen to
widgets and icons, as the screenshots show they need.

## Build

`wall.ts` gets a Duo canvas of 951 × 669 pt at @3x and `layouts.ts` a measured Duo entry. The files
land as `applications/backgrounds/iphone-duo-lock-background.png` and
`iphone-duo-home-background.png`, generated like the others.
