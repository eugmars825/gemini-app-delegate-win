---
version: alpha
name: Jalousie Gloam
description: "A dark, ambient iOS style in which time is a louvred blind: the home screen is 32 full-width slats, each coloured by the sky at that half hour, from navy through rose, cream and blue to orange, crimson and indigo. The slats part around the present moment to reveal a pale window with a huge condensed clock. Supporting screens sit on a deep blue-green wall with quiet SF Pro, white-framed louvred tiles and one sunlight yellow #FFD27A."
colors:
  primary: "#FFD27A"
  accent: "#FFD27A"
  dark:
    wall: "#12262C"
    wall-high: "#1C363D"
    section-wall: "#1B343B"
    text: "#F0F3EE"
    soft: "#A9BCBD"
    sun: "#FFD27A"
    ink: "#10242C"
    silhouette: "#081619"
    rule: "#FFFFFF24"
    frame: "#E9EDE9"
    sill: "#CBD3CF"
    glow-core: "#FFFFFF"
    glow-halo: "#FFE9B0"
    haze: "#FFF1D2"
    beam-near: "#FFE0A0"
    beam-far: "#FFC766"
    night: "#0B1530"
    pre-dawn: "#33407A"
    dawn-mauve: "#86709F"
    dawn-rose: "#E79A92"
    dawn-peach: "#F7C79A"
    morning-cream: "#F3E3C0"
    morning-blue: "#C4E0E6"
    day-blue: "#8FC4E2"
    high-blue: "#4E9DD8"
    evening-gold: "#F8C871"
    evening-orange: "#F5924A"
    evening-red: "#DF5B4C"
    dusk-plum: "#99476F"
    dusk-violet: "#453A74"
typography:
  clock: { fontFamily: SF Pro Condensed, fontSize: 92px, fontWeight: 500, lineHeight: 0.96 }
  figure: { fontFamily: SF Pro Condensed, fontSize: 44px, fontWeight: 600, lineHeight: 1.2 }
  page-title: { fontFamily: SF Pro, fontSize: 34px, fontWeight: 700, lineHeight: 1.2 }
  finding: { fontFamily: SF Pro, fontSize: 28px, fontWeight: 700, lineHeight: 1.2 }
  status: { fontFamily: SF Pro, fontSize: 22px, fontWeight: 600, lineHeight: 1.25 }
  tile-title: { fontFamily: SF Pro, fontSize: 20px, fontWeight: 600, lineHeight: 1.25 }
  body: { fontFamily: SF Pro, fontSize: 17px, fontWeight: 400, lineHeight: 1.3 }
  row-value: { fontFamily: SF Pro, fontSize: 17px, fontWeight: 600, lineHeight: 1.3 }
  button: { fontFamily: SF Pro, fontSize: 17px, fontWeight: 600, lineHeight: 1.0 }
  tile-line: { fontFamily: SF Pro, fontSize: 15px, fontWeight: 400, lineHeight: 1.3 }
  slat-event: { fontFamily: SF Pro, fontSize: 14px, fontWeight: 600, lineHeight: 1.0 }
  slat-hour: { fontFamily: SF Pro, fontSize: 13px, fontWeight: 500, lineHeight: 1.0 }
  axis: { fontFamily: SF Pro, fontSize: 13px, fontWeight: 400, lineHeight: 1.3 }
rounded:
  slat: 0px
  frame: 0px
  now-marker: 3px
  diagram: 28px
  pill: 9999px
spacing:
  margin: 24px
  diagram-margin: 16px
  opening: 236px
  slat-pitch: 19.9px
  tile-slat-pitch: 13px
  tile-frame: 7px
  sill-height: 9px
  sill-overhang: 5px
  column-gap: 26px
  tile-gap: 30px
  row-height: 44px
  chart-height: 356px
  diagram-height: 400px
  button-height: 52px
---

## Project overrides

- **Web & mobile-first adaptation (`site/`)**: Adapts Jalousie Gloam to a responsive desktop and mobile-first product site for `gemini-app-delegate-win`, keeping dark mode (`#1C363D -> #12262C`, `#F0F3EE`, `#A9BCBD`, `#FFD27A` Sun, `#10242C` Ink) as the default appearance while preserving the existing light-mode toggle (`Daylight Blind`, derived from Frame `#E9EDE9`, Sill `#CBD3CF`, Haze `#FFF1D2`, and Ink `#10242C`).
- **Rounded assets & frames (explicit user requirement)**: The app icon (`assets/icon.png`), all four product screenshots (`assets/screenshots/*.png`), showcase frames, thumbnail tiles, and lightbox modal use crisp rounded corners (baked 4x supersampled transparent RGBA corners plus matching CSS `border-radius` of `10px`, `18px-20px`, `22px-24px`, and `28px`). Horizontal slats inside the parted blind remain square (`0px`) and flush except at the parted opening.
- **Reference media note**: `https://stringers.io/styles/refs/jalousie-gloam.jpg` returned HTTP 404; visual calibration used the four catalog reference screens (`jalousie-gloam-{cover,feed,stats,detail}.webp`).
- **Editorial chrome refinement (v7)**: Frames Jalousie Gloam's palette, 32-slat scroll blind, and rounded app media with architectural editorial chrome: lightweight display typography (`Plus Jakarta Sans` 300/400), 4-corner bracketed monospace CTAs, crosshair-framed hairline ledgers, open viewport hero scrim with bottom preview dock, curtain elevation riser on `#screenshots`, and 25-tick ruler scrubbers with a live needle.

# Design System: Jalousie Gloam (iOS)

All dimensions are iOS points (front matter writes `px`; 1px = 1pt). Reference device: iPhone 17 Pro, 402 × 874pt. Dark mode is the only look. Translucent tokens are written as `#RRGGBBAA`. `lineHeight` values are approximate ratios. The 19.9pt slat pitch is the result of (874 − 236) ÷ 32; recompute it for other screen heights.

## 1. Visual Theme & Atmosphere

Jalousie Gloam turns a day into a physical object: a horizontal blind hung over the whole screen. Every slat is half an hour, painted the colour of the sky at that moment, so the screen reads top to bottom as night, dawn, noon, sunset, night. At the present time the blind is parted. Slats beside the opening turn edge-on, and a pale landscape with a glowing disc shines through behind one very large clock.

It is an ambient screen first: understood in a glance from across a room, with no cards, buttons or charts on it. The remaining screens step back into the dim room behind the blind — a deep blue-green wall with quiet white text — where the same louvre returns as small framed tiles, as an upright year chart, and as a cut-away diagram.

The signature move is **the louvre as scale**: repeated identical slats carry a colour ramp, and *how far they are opened* carries state.

**Key Characteristics:**
- 32 edge-to-edge slats coloured by a continuous day ramp, with a 236pt opening at "now"
- 92pt SF Pro Condensed clock inside the opening, dark ink on pale sky
- Each slat lit like a real one: pale top edge, body colour, dark lower lip; two thin vertical cords
- Blue-green wall gradient `#1C363D` → `#12262C` on every other screen
- One accent, sunlight yellow `#FFD27A`, meaning "active now" and "do this"
- Square corners for slats and frames; a 28pt radius only on the diagram; capsules for controls
- Glow, not border, marks the live item

## 2. Color Palette & Roles

### Room
- **Wall** `#1C363D` → `#12262C`, top to bottom: background of all supporting screens. The home screen uses `#12262C` as the dark seen between turned slats.
- **Text** `#F0F3EE`: titles, names, row text. **Soft** `#A9BCBD`: sentences, idle status, axes.
- **Sun** `#FFD27A`: the live tile's status line, slider fill, selected tab, primary capsule.
- **Ink** `#10242C`: text on pale slats, on the open sky and on the yellow capsule.
- **Frame** `#E9EDE9`, **Sill** `#CBD3CF`: tile frames only. **Rule**: white 14%, 0.5pt.

### Day ramp
Colour comes from a height value (the sun's elevation in degrees), with separate morning and evening keys. Interpolate linearly in RGB.

| Height | Morning | Evening |
|---|---|---|
| lowest | `#0B1530` (−40) | `#0A1228` (−60), `#0E1836` (−34) |
| −18 | `#14224A` | `#1A2450` |
| −10 | `#33407A` | `#453A74` |
| −5 | `#86709F` | `#99476F` |
| −1 | `#E79A92` | `#DF5B4C` |
| 3 | `#F7C79A` | `#F5924A` |
| 9 | `#F3E3C0` | `#F8C871` |
| 16 | `#C4E0E6` | `#D9DDC4` |
| 26 | `#8FC4E2` | `#8FC4E2` |
| 72 | `#4E9DD8` | `#4E9DD8` |

Morning is pink and milky; evening is orange and plum. Keep that asymmetry: it tells the two ends of the day apart without labels.

If you do not need real astronomy, use this ready-made ramp of 32 half-hour slats, 5:00 to 20:30 (a short winter day):

`#121F45 #182650 #2D3A70 #6E6295 #DD9693 #F7C99C #F4DDB8 #DFE2D0 #C7E0E4 #B5D8E5 #A7D1E4 #9CCBE3 #95C7E2 #92C5E2 #93C6E0 #9AC8DE #A6CCD9 #B6D1D2 #CBD8CA #E0D8B2 #F1CD84 #F7B160 #EF824B #BC515D #663F72 #333165 #19234F #151F46 #111B3D #0E1835 #0D1632 #0C152F`

The ramp is not limited to daylight. Map it to any quantity that rises and falls — tide, temperature, energy, crowding — with navy as the low rest state, blue as the plateau and the warm bands as the transitions worth noticing.

### Text on the ramp
Compute 0.2126R + 0.7152G + 0.0722B on the 0–1 sRGB values. Above 0.50 use Ink, otherwise white.

Contrast: Text on wall 11.4–14.0:1; Soft 6.5–7.9:1; Sun 9.0–11.0:1; Ink on the Sun capsule 11.2:1. Applying the slat rule at label height gives about 5.1:1 or better for event labels across the whole ramp, with the crimson slat lowest; hour labels at 90% opacity reach at least 4.8:1 where they are printed. Clock ink on the open sky is 10.8:1 at the top and 12.8:1 at the bottom of the reference view; its 85% caption is 7.4–8.5:1.

## 3. Typography & Hierarchy

| Role | Font | Size | Weight | Tracking | Use |
|---|---|---|---|---|---|
| Clock | SF Pro, condensed width | 92pt | 500 | 0 | Current value in the opening, in an 88pt-high frame |
| Figure | SF Pro, condensed width | 44pt | 600 | 0 | The one total on the year screen |
| Page title | SF Pro | 34pt | 700 | 0 | Name of the tile screen |
| Finding | SF Pro | 28pt | 700 | 0 | The diagram's result as a sentence |
| Status | SF Pro | 22pt | 600 | 0 | What is true now, directly under the clock |
| Tile title | SF Pro | 20pt | 600 | 0 | Tile name; also the slider readout |
| Body | SF Pro | 17pt | 400 | 0 | Until-line (85%), subtitles, explanations, row labels |
| Row value / button | SF Pro | 17pt | 600 | 0 | Right-hand values; capsule label |
| Tile line | SF Pro | 15pt | 400 | 0 | Tile status, Soft or Sun |
| Slat event | SF Pro | 14pt | 600 | 0 | Named moments printed on a slat, trailing |
| Slat hour | SF Pro | 13pt | 500 | 0 | Every fourth slat, leading, 90% opacity |
| Axis | SF Pro | 13pt | 400 / 500 | 0 | Months below; hour lines inside the chart |

Principles: condensed width is reserved for the two hero numbers. Everything else is standard SF Pro at default tracking. Use monospaced digits for all times and a numeric content transition when they change. Copy is short and plain: a state, then when it ends.

## 4. Component & Surface Craft

- **Slat**: full-width rectangle, no radius. Vertical gradient from the ramp colour: mixed 30% toward white at 0%, pure at 28%, 13% toward black at 86%, 46% toward black at 100%. The dark lip is the only separator.
- **Parting**: slats before "now" stack above the opening, later ones below. By distance from it, slats shrink to 34%, 62%, 84%, then 100% of their pitch, leaving wall-coloured gaps. Upper slats sit 20% down their spare space, lower ones 80% down.
- **Cords**: 1.6pt white 55% line plus a 1.2pt black 22% line beside it, at 47.5% and 97% of the width. Move them if they would cross the clock or labels.
- **View through the opening**: ramp colour at the top blending 62% toward haze `#FFF1D2` at the bottom (10% at night). A 42pt white disc inside a 240pt radial glow — white 95%, `#FFE9B0` 55%, clear — that travels with time. A soft wavy ridge rises to about 80–92% of the view's height, with a flat, simplified skyline in front whose peaks reach 86% and whose base sits at 95.5%. Both are tinted from the current ramp colour, never black.
- **Louvred tile**: the same view behind slats on a 13pt pitch, slat height 13 × (1 − 0.8 × openness), minimum 2.6pt; cords at 20% and 80%. A 7pt square off-white frame, then a 9pt sill overhanging 5pt each side with a shadow of black 40% / r5 / y5.
- **Live glow**: the active tile casts Sun at 42%, radius 30, y 0. Idle tiles cast black 35%, radius 10, y 6.
- **Cut-away diagram**: 400pt high, 28pt continuous radius, 16pt margin. The left 36% is bright sky with a 34pt disc; the rest is wall `#1B343B`. Angled slats, 46pt long on a 40pt pitch, are 6.5pt round-capped strokes in ramp colours mixed 25% toward white, over a 9pt black 35% stroke. Between them pass flat beams fading `#FFE0A0` 95% → `#FFC766` 28%. One `#081619` silhouette gives scale.
- **Primary capsule**: full width, 52pt high, Sun fill, Ink label. It states the exact result ("Set to 38°").
- **Slider**: system slider tinted Sun, 16pt from a 46pt-wide right-aligned readout.
- **Chrome**: system floating glass tab bar, three filled symbols, selected in Sun; 44pt glass back circle. No bar on the home screen's top edge and no tab bar on the detail page.

## 5. Layout, Spacing & Rhythm

- Margin is 24pt for all text, including slat labels. Only slats, the year chart (both edge to edge) and the diagram (16pt) break it.
- **Home**: blind fills the full screen under the status and tab bars. Clock block starts 24pt into the opening and stays on the left; the disc owns the right. Print hours every fourth slat on the left, and at most five named events on the right.
- **Tiles**: two staggered columns, 26pt apart, tiles 30pt apart vertically, with deliberately unequal heights (248 / 190 left, 176 / 262 right). Name 20pt under the frame, status 1pt below.
- **Year**: figure, sentence, 20pt, full-bleed 356pt chart, month labels 8pt below, then three 44pt rows with 0.5pt rules between.
- **Detail**: diagram, 22pt, finding, sentence 4pt below, slider 20pt below, capsule pinned at the bottom.
- Leave empty wall between content and the tab bar. The room should feel dim and uncrowded.

## 6. Data, Media & Interactive States

- **Scrub the blind**: a vertical drag moves the opening through the day, one slat per half hour. Clock, status, sky, disc and ink colour follow continuously; clamp before the ends so slats always remain on both sides. A tap opens the detail.
- **Year chart**: 52 upright slats, one per week, each a vertical ramp of its own day (3:30 to 20:30, 27 stops), shaded left to right with white 20% → clear → black 30%. Neighbouring slats differ slightly, so the seasonal curve appears by itself. Three 0.7pt white 45% guides are labelled inside the chart, 10pt above the line.
- **Current week**: a 2.2pt white outline, 3pt radius, spanning only the active range. No other annotation.
- **Openness as state**: 100% open, 72%, 50% and 30% are visibly different. Use openness for progress, availability or intensity, and always restate it in words.
- **Direct manipulation**: in the diagram the slider tilts slats, beams narrow in proportion, and the sentence recalculates. The capsule animates to the recommended position with a smooth curve.
- **Live versus idle**: live has yellow glow, yellow line and visible disc; idle has a grey-green line, neutral shadow and no disc. One live tile at a time.
- **Imagery**: only code-drawn sky, ridge and roofline shapes. Replace the skyline with any two-layer horizon that suits the topic — coast, trees, a city, machinery.

## 7. Do's & Don'ts

**Do**
- Keep slats identical in size and let colour do the telling.
- Shade every slat with a pale top and a dark lower lip.
- Keep the opening calm: one number, one state, one time.
- Use the same ramp in the home blind, tiles, chart and diagram.
- Switch label ink by slat brightness.

**Don't**
- Don't use Sun yellow for decoration or on more than one live item.
- Don't round, space out or outline the slats, or put text on turned ones.
- Don't run cords through the clock or the status line.
- Don't use pure black walls, or a plain linear rainbow in place of the ramp.
- Don't place cards, chips or buttons on the home blind.
- Don't use condensed type for body text or labels.
