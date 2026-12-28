# Animation guide

There is no motion capture. Characters are rigged meshes driven by a procedural animator (`src/render/anim.ts`).

- **Feet** are locked to the floor in world space during each stance and swing to a predicted landing spot, so stride matches real speed and players do not skate. Two-bone IK bends the knees.
- **Action poses** live in `src/render/poses.ts` as keyframes for a right-footed player and are mirrored for the left. Field meanings are at the top of that file. `air: true` places the feet relative to the pelvis, for flips, dives and falls.
- **Ball contact** is automatic. Kicks reach the ball at `act.contact`; tricks reach it at each touch time in `src/config/tricks.ts`; dribbles reach it just before every touch. Keepers' hands aim at the real ball.

## Animation lab
Open `/lab.html`. Pick an action, slow it down, pause, step one frame at a time, show the skeleton, and see a marker on the frame where the ball is struck.

## Replacing the models
`public/models/characters.glb` can be swapped for an artist's file if it keeps:

- Bones `m_hips`, `m_spine`, `m_chest`, `m_neck`, `m_head`, then `clav`, `arm`, `fore`, `hand`, `thigh`, `shin`, `foot`, `toe` with `L` and `R`, and the same set with `f_`. Rest pose: arms about 45 degrees down, facing +Z, metres.
- Mesh nodes `mesh_m_body`, `mesh_m_tank`, `mesh_m_jersey`, `mesh_m_hoodie`, `mesh_m_shorts`, `mesh_m_joggers`, `mesh_m_socks`, `mesh_m_shoes`, `mesh_m_gloves`, `mesh_m_wrist`, the `f_` versions, `mesh_hair_*`, `mesh_acc_*`, and a lighter `lo_` copy of each.
- Attributes `_DATA` (ink, trim edge, muscle mass, extra) and `_TAG` (material id, bit mask of the garments that hide this vertex). `tools/build_characters.py` shows how each is made.
