#!/usr/bin/env python3
"""Frame statistics for the environment gallery: luma distribution, saturation, and pose-checked diff.

    /tmp/bpyenv/bin/python scripts/geometry/frame-stats.py docs/environment/screenshots/after
    /tmp/bpyenv/bin/python scripts/geometry/frame-stats.py docs/environment/screenshots/after \\
        --against docs/environment/screenshots/before

Every number in `docs/environment/RENDERING.md` and in the gallery READMEs came from here, so the
method needs to be reproducible rather than re-derived per investigation. Two things that look
obvious are wrong for this content and this script exists to keep them wrong-proof:

* **Sampling on a fixed stride aliases the skyline.** CBD facades are a periodic grid of windows, so
  a stride of 257 lands on a different phase of that grid than a stride of 254 and the reported
  saturation moves by ten points without the image changing. Every earlier probe in this session used
  a stride. This one box-filters the whole frame down to 160x90 first — an honest area average — and
  then reads *every* pixel of that. The statistics are therefore about the frame, not about a window
  pattern.
* **A mean alone hides the failures that matter.** A tone curve that clips shadows to zero and a
  grade that lifts nothing both keep a normal mean. That is why p5/p50/p95 are printed alongside: the
  first graded render looked fine on mean and sd until p5=0 said the blacks had been crushed.
"""

from __future__ import annotations

import sys
from pathlib import Path

from PIL import Image

THUMB = (160, 90)


def box_filter(path: Path) -> Image.Image:
    """Area-average a whole frame. BOX does a real downsample; the default would throw pixels away."""
    return Image.open(path).convert('RGB').resize(THUMB, Image.Resampling.BOX)


def stats(path: Path) -> dict:
    raw = box_filter(path).tobytes()
    n = len(raw) // 3
    lum = [0.2126 * raw[i] + 0.7152 * raw[i + 1] + 0.0722 * raw[i + 2] for i in range(0, len(raw), 3)]
    chroma = []
    for i in range(0, len(raw), 3):
        hi = max(raw[i], raw[i + 1], raw[i + 2])
        lo = min(raw[i], raw[i + 1], raw[i + 2])
        if hi > 0:
            chroma.append((hi - lo) / hi)
    ordered = sorted(lum)
    mean_l = sum(lum) / n
    sd_l = (sum((v - mean_l) ** 2 for v in lum) / n) ** 0.5

    def percentile(q: float) -> float:
        return ordered[min(n - 1, int(q * n))]

    return {
        'mean': mean_l,
        'sd': sd_l,
        'sat': sum(chroma) / len(chroma) * 100,
        'p5': percentile(0.05),
        'p50': percentile(0.5),
        'p95': percentile(0.95),
    }


def diff(path_a: Path, path_b: Path) -> tuple:
    """Per-pixel worst-channel delta between two frames of the *same* view.

    8 is the threshold `MODELLING.md` uses for geometry drift, and it is deliberately above the
    banding floor of the PNG encode.
    """
    pa, pb = box_filter(path_a).tobytes(), box_filter(path_b).tobytes()
    if len(pa) != len(pb):
        raise SystemExit(f'{path_a.name} and {path_b.name} are different sizes — different poses?')
    total = len(pa) // 3
    moved, worst, sum_delta = 0, 0, 0
    for i in range(0, len(pa), 3):
        d = max(abs(pa[i] - pb[i]), abs(pa[i + 1] - pb[i + 1]), abs(pa[i + 2] - pb[i + 2]))
        sum_delta += d
        if d > 8:
            moved += 1
        worst = max(worst, d)
    # mean is in 0-255 units, not per cent, because that is the unit every table in
    # docs/environment/RENDERING.md is written in and a silent rescale there would be worse than a
    # confusing one here.
    return moved / total * 100, sum_delta / total, worst


def main() -> int:
    args = sys.argv[1:]
    if not args:
        print(__doc__)
        return 2
    folder = Path(args[0])
    against = Path(args[args.index('--against') + 1]) if '--against' in args else None
    print(f'# {folder}')
    for png in sorted(folder.glob('*.png')):
        if png.name.startswith('diff-'):
            continue
        s = stats(png)
        line = (
            f'{png.name:30s} mean {s["mean"]:6.1f}  sd {s["sd"]:5.1f}  '
            f'sat {s["sat"]:5.1f}%  p5/p50/p95 {s["p5"]:3.0f}/{s["p50"]:3.0f}/{s["p95"]:3.0f}'
        )
        if against is not None:
            other = against / png.name
            if other.exists():
                moved, mean_delta, worst = diff(png, other)
                line += (
                    f'  | vs {against.name}: moved {moved:5.1f}%  '
                    f'mean {mean_delta:5.2f}  worst {worst:3d}'
                )
        print(line)
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
