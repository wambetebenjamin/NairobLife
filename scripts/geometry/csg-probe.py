#!/usr/bin/env python3
"""Prove that real solid geometry and GLB export work in this checkout, without Blender.

This is the capability question that decided how the landmarks get modelled. The reference
photographs show arched recesses, chamfered cornices and curved balcony slabs; the runtime
geometry in src/world/geometry/landmarks.ts is built from coloured cuboids, which can suggest
those shapes at a distance and cannot make one up close (the first Kencom "arch head" was two
boxes and read as tabs sticking out of the wall).

manifold3d is a solid modeller that installs from PyPI. Booleans on it produce watertight
meshes, trimesh gives them UVs, and GLB export writes an asset file. That is a genuine authoring
path for anything the cuboid DSL cannot express — with no engine and no DCC in the picture,
because bpy will not import here (see scripts/geometry/setup-toolchain.sh).

Run it as a check, not as a build step:

    /tmp/geometry-venv/bin/python scripts/geometry/csg-probe.py [--out /tmp/facade.glb]

It exits non-zero if the boolean is not watertight or the GLB does not round-trip, so the
capability claim stays true or fails loudly.
"""

from __future__ import annotations

import argparse
import sys

import numpy as np
import trimesh
import manifold3d as md
from pathlib import Path


def arch_recess(x: float, width: float, height: float, depth: float) -> md.Manifold:
    """One arched opening: a rectangle with a half-cylinder on top. The shape the Kencom
    recesses and the Archives arcade actually are, and the shape a cuboid cannot be."""
    rect = md.Manifold.cube([width, height, depth]).translate([x, -height / 2 + depth, 0])
    head = md.Manifold.cylinder(depth, width / 2, width / 2, 24).rotate([0, np.pi / 2, 0])
    head = head.translate([x, height / 2 - height / 2 + depth, 0])
    return md.Manifold.batch_boolean([rect, head], md.OpType.Add)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default='/tmp/facade.glb')
    args = ap.parse_args()

    wall = md.Manifold.cube([20, 8, 1])
    bays = [arch_recess(-8 + i * 2, 1.5, 5, 1.0) for i in range(9)]
    facade = wall - md.Manifold.batch_boolean(bays, md.OpType.Add)

    out = facade.to_mesh()
    verts = np.asarray(out.vert_properties, dtype=float)[:, :3]
    faces = np.asarray(out.tri_verts, dtype=np.int64)
    mesh = trimesh.Trimesh(vertices=verts, faces=faces, process=True)
    mesh.fix_normals()

    print(f'boolean: {len(mesh.faces)} triangles, {len(mesh.vertices)} vertices, '
          f'watertight={mesh.is_watertight}, euler={mesh.euler_number}, volume={mesh.volume:.2f}')
    if not mesh.is_watertight:
        print('FAIL: the CSG result is not a solid, so it could not be collided with', file=sys.stderr)
        return 1

    mesh.visual = trimesh.visual.TextureVisuals(
        uv=np.column_stack([(mesh.vertices[:, 0] + 10) / 20, (mesh.vertices[:, 1] + 4) / 8])
    )
    blob = mesh.export(file_type='glb')
    Path(args.out).write_bytes(blob)

    back = trimesh.load(args.out, file_type='glb', force='mesh')
    ok = len(back.faces) == len(mesh.faces) and back.visual.uv is not None
    print(f'glb: {len(blob)} bytes -> reloaded {len(back.faces)} triangles, uv={back.visual.uv is not None}, '
          f'extents={np.round(back.extents, 2).tolist()}')
    if not ok:
        print('FAIL: the exported GLB does not round-trip', file=sys.stderr)
        return 1
    print('PASS: authored solid + GLB round-trip, no Blender and no engine involved')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
