# "Cat named Maggie" provenance

The 3D cat (art style "3D Cat") is built from
"Cat named Maggie" by ChamberSu1996 (ChamberSu on Sketchfab):

https://sketchfab.com/3d-models/cat-named-maggie-7a078f6d97c748e3b19a042d71e2f012

It is licensed under Creative Commons Attribution 4.0 International
(CC BY 4.0): https://creativecommons.org/licenses/by/4.0/

The GLB was downloaded from the Objaverse mirror of Sketchfab's Creative Commons
models (`allenai/objaverse` on Hugging Face). Its path and SHA-256 are recorded
in `source-manifest.json`. No code from either source was run.

Changes made by the scripts in `artwork/model-cat/tools/`:

- only the cat's body, ear-fur, brow-and-whisker, tongue, eyeball and iris
  meshes are packed into the compact `artwork/model-cat/maggie-cat.bin`; the
  source's fur layers, fur planes, corneas and eye textures are left out;
- the skin and tongue textures are resized to 512 and 256 px WebP, and the skin
  is recoloured to a white coat that keeps the pink nose, mouth, paw pads, inner
  ears and eye rims;
- the irises are laid on the eyeballs, a little wider, and painted by the app a
  soft blue with a vertical pupil and a catchlight; the lids close over them; a
  pink nose, mouth line and fine lid rims are painted on the muzzle and face,
  and the tongue is painted a soft pink;
- the tail rig is refined from four to nine joints;
- the proportions are changed to read well at companion size: a fuller trunk
  and legs, a head about a quarter larger and a tail about three fifths as long
  with a thicker core, carried low and curled;
- the coat is changed to a long-haired (Maine Coon) one: a hair length and
  direction per vertex for the ruff, chest, belly, britches, legs and plume
  tail, drawn as brushed-out strands rooted on the skin with a soft tuft inside
  each ear, and small pale lynx tips added to the ears;
- the walk clip is resampled and each paw's stance retargeted to a steady speed;
- the sitting and paw-licking poses are fitted from the author's static sitting
  copy, and the calm sit mirrors one front leg.

Running, turning, idling and clipboard acting are Followmeow's own code. The
author does not endorse Followmeow.
