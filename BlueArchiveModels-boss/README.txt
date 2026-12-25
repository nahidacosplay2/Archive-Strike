Blue Archive boss asset export
================================
Offline extraction from a locally installed copy. Character models and animations only.
The archive contains exactly 11 named groups. No original game bundles, logs, account
metadata, user documents, or scripts. Do not infer that redistribution is licensed;
all original assets remain the property of their respective rights holders.

Models: FBX files with accompanying PNG textures. Import the FBX in Blender or another
compatible program without moving the texture files. The Models directory contains
the boss, variants, and named boss-specific parts observed in the original assets.
Animations: Unity YAML (.anim) and JSON dumps of named animation clips. Some clips are
material, effect, or scene-specific. FBX stacks are not necessarily all skeletal:
see fbx-validation.csv for the number of stacks with actual keyed curves.
Mesh/material rendering may require recreating game-specific shaders.
Daath is incomplete: only cutin mesh/halo/arm and related textures are present in
the local installation; no EN0012 animation clip was found. No animation was invented.
Decagrammaton contains the confirmed EN0020 form and the original Automata_Decagrammaton1_spr
Spine data (texture, atlas, and binary skeleton). Unconfirmed EN0018/19/21 models are
intentionally omitted from this archive. Malkuth EN0015 is separate.
Unnamed or ambiguously attributed Recorded/FX clips and unrelated scene models are
excluded; every explicitly boss-named extracted Unity clip is included once per
exact file hash, together with its detailed JSON where available.

manifest.csv: relative paths, types, lengths and SHA256 hashes of the media files.
fbx-validation.csv: structure check of exported FBX animation stacks and keyed curves.