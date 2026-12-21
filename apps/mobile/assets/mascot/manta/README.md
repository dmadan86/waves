# Blue Manta (voice listener mascot)

An original semi-stylised manta ray for Tell Waves. There is no binary asset: it is drawn
in code (react-native-svg, animated with reanimated on the UI thread), so nothing here
ships in the app bundle.

**Source.** The owner-supplied procedural reference (geometry, materials, motion maths),
kept in `docs/design/manta/` (`blue-manta-reference.html`, the original fragment and
`manta-render.png`). The app does not load them. The app version is a 2.5D redraw of that
look, not the reference's 3D rasteriser.

**Licence.** The repository's AGPL.

**Where things are**
- Colours and geometry: `src/components/companion/mantaTheme.ts` (change `MANTA.blue`
  to recolour; the light/dark shades are beside it).
- Artwork: `src/components/companion/mantaArtwork.tsx` (the owner SVG, `docs/design/manta/waves-blue-manta.svg`, ported verbatim); pivots and crop in `mantaTheme.ts`; part transforms in `mantaTransform.ts`.
- Drawing and animation wiring: `src/components/companion/MantaArt.tsx`.
- Motion maths (amplitude smoothing, wing flex, bob, tail, blink, ripples), unit
  tested: `src/lib/voice/mantaMotion.ts`.

**Swap the mascot.** `COMPANION_ART` in `src/components/companion/WavesCompanion.tsx`
(`'manta'` or `'drop'`). A new mascot is a new component with the same props as
`MantaArt` (`mood`, `level`, `width`); the voice logic is not touched.
It reads the level the voice screen already has: it never records audio.
