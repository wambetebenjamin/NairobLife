#!/bin/sh
# Set up the geometry toolchain this repository measures and authors with.
#
# Why a venv: the image this runs in has no root, so `pip install` is blocked by PEP 668, and
# it has no apt, so system packages cannot be added. A venv plus PyPI gets everything that is
# pure Python or ships manylinux wheels.
#
# What is NOT installable here, so nobody wastes time on it:
#   - `bpy` (Blender as a module) installs but cannot import: it needs libXrender.so.1, which
#     exists nowhere in the image and cannot be fetched (outbound is limited to
#     github/npmjs/PyPI). No amount of pip fixes a missing X11 client library.
#   - Unity, Godot and Unreal are engine installers, not PyPI packages, and this project's
#     runtime is the browser Three.js/Rapier game in src/ — a second engine would not be able
#     to drive the existing controls, traffic, physics or tests.
#
# Usage: sh scripts/geometry/setup-toolchain.sh [dir]   (default /tmp/geometry-venv)
set -e
DIR="${1:-/tmp/geometry-venv}"
python3 -m venv "$DIR"
# numpy/scipy: the FFT that turns a reference photo into a bay count (measure-references.py).
# trimesh + manifold3d: real solid geometry — watertight booleans, arches, chamfers — which the
#   cuboid-only geometry in src/world/geometry cannot express.
# pygltflib + pillow: writing and re-reading GLB with UVs, so an authored asset can be a
#   repository file instead of a claim. See docs/BLENDER_ASSETS.md for when a GLB is required.
"$DIR/bin/pip" install --quiet --upgrade pip
"$DIR/bin/pip" install --quiet numpy scipy pillow trimesh manifold3d pygltflib
"$DIR/bin/python" - <<'PY'
import numpy, scipy, trimesh, manifold3d, pygltflib, PIL  # noqa: F401
print('geometry toolchain ready:', numpy.__version__, trimesh.__version__, PIL.__version__)
PY
echo "run: $DIR/bin/python scripts/geometry/measure-references.py"
