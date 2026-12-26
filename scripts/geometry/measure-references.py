#!/usr/bin/env python3
"""Measure the reference photographs instead of eyeballing them.

The modelling record (docs/environment/MODELLING.md) admits that the first pass read the
reference images for colour and then guessed the rhythm. Guessing produced a "nine-bay
arcade" on the Kenya National Archives that no photograph supports. This script replaces the
guess with a measurement: for each reference image it finds the horizontal band whose column
luminance is the most periodic, resolves that period into a bay count with a real FFT, and
reports the confidence of the result. A low-confidence image is reported as unmeasurable
rather than as a number, because an oblique street shot of a building whose facade fills a
quarter of the frame genuinely does not say how many bays it has.

Usage:
    scripts/geometry/measure-references.py                    # all targets, writes JSON
    scripts/geometry/measure-references.py kencom-house       # one target, prints detail

Output: docs/environment/reference/metrics/<target>.json
Run with the geometry venv (scripts/geometry/setup-toolchain.sh) or any Python that has
numpy and Pillow.
"""

from __future__ import annotations

import json
import sys
import unicodedata
from pathlib import Path

import numpy as np
from PIL import Image

REPO = Path(__file__).resolve().parents[2]
IMAGES = REPO / 'docs' / 'environment' / 'reference' / 'images'
OUT = REPO / 'docs' / 'environment' / 'reference' / 'metrics'

# What each model asserts today, so the measured figure has something to disagree with.
# `bays` is the count of window columns on the main elevation; `storeys` the punched rows.
# `bays` is the count of window columns on the elevation the model draws as a facadeGrid, and
# `note` says where the comparison is not apples to apples (a tower drawn as a lathe has floor
# bands, not bays, and a pair of slabs measures one slab at a time).
# `lights` is how many window columns the model draws across the elevation the photograph looks
# at — bays multiplied by lights per bay, because that is what a photograph resolves: Kencom's
# rhythm is 12 bays of paired lights, so its pitch is 24, not 12. `None` means there is no
# number to compare against, either because the model has no such elevation (a tower of floor
# bands) or because the pack holds no photograph of it to measure.
MODEL = {
    'archives': {
        'lights': 12,
        'kind': 'Kenya National Archives',
        'note': 'Upper band, full width: one light per bay, twelve of them.',
    },
    'kencom': {
        'lights': 24,
        'kind': 'KenCom Building',
        'note': 'Twelve bays of paired lights on the long elevation.',
    },
    'hilton': {
        'lights': None,
        'kind': 'Hilton Hotel',
        'note': 'The pack has no downloaded photograph of the Hilton, only a linked source.',
    },
    'teleposta': {
        'lights': 5,
        'kind': 'Teleposta Towers',
        'note': 'Five strip bays per slab; the best-measuring band covers one slab.',
    },
    'icea': {
        # Nine bays is what the model draws, and it is declared here so the two cannot drift —
        # but the pack holds no licensed photograph of ICEA, so nothing grades it.
        'lights': 9,
        'kind': 'ICEA Building',
        'note': 'The pack has no downloaded photograph of ICEA, only a linked source.',
    },
    'anniversary': {
        'lights': 24,
        'kind': 'Anniversary Towers',
        'note': (
            'Three lights behind every one of the four piers a tower, so twelve a tower and '
            'twenty-four across the pair, which is the pitch the photograph resolves.'
        ),
    },
}

# Bays a CBD facade can plausibly have. Anything outside this is texture noise or sky.
K_MIN, K_MAX = 5, 28
# The band has to be inside the building, so ignore the top and bottom of the frame.
BANDS = np.linspace(0.12, 0.86, 60)
BAND_H = 0.085


def slug(name: str) -> str:
    return unicodedata.normalize('NFKD', name).encode('ascii', 'ignore').decode().lower().replace(' ', '-')


def column_profile(im: Image.Image, y0: float, y1: float, x0: float, x1: float) -> np.ndarray:
    """Mean luminance per image column over a band, de-trended and smoothed."""
    w, h = im.size
    box = (int(w * x0), int(h * y0), int(w * x1), int(h * y1))
    strip = im.crop(box).convert('L')
    a = np.asarray(strip, dtype=float)
    # A 3 px box blur is enough to kill sensor/JPEG noise without erasing a bay.
    kernel = np.ones(3) / 3
    col = a.mean(axis=0)
    col = np.convolve(np.pad(col, 1, mode='edge'), kernel, mode='valid')
    # Remove the linear trend: an oblique facade brightens towards one end.
    x = np.linspace(0, 1, col.size)
    fit = np.polyfit(x, col, 1)
    return col - np.polyval(fit, x)


def spectrum(col: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Bay-frequency components, whitened against the 1/f trend of the facade's big masses.

    A raw FFT of a building elevation is dominated by its largest shapes — the portico, the end
    pavilions, the shadow side — which is a 2- or 3-cycle signal. The bay rhythm is a weaker,
    higher-frequency one sitting on top of it, so the log spectrum is fitted and divided out.
    What is left is a measure of *repetition*, and a peak in it is a bay count.
    """
    n = col.size
    amp = np.abs(np.fft.rfft(col * np.hanning(n)))
    freqs = np.fft.rfftfreq(n, d=1.0 / n)
    band = (freqs >= K_MIN) & (freqs <= K_MAX) & (amp > 0)
    f, a = freqs[band], amp[band]
    if f.size > 4:
        fit = np.polyfit(np.log(f), np.log(a), 1)
        a = a / np.exp(np.polyval(fit, np.log(f)))
    return f, a / (np.median(a) or 1)


def measure(path: Path) -> dict:
    im = Image.open(path)
    w, h = im.size
    best: dict | None = None
    for y in BANDS:
        if y + BAND_H > 0.92:
            continue
        col = column_profile(im, y, y + BAND_H, 0.06, 0.94)
        freqs, amp = spectrum(col)
        if freqs.size == 0:
            continue
        i = int(np.argmax(amp))
        # Contrast of the band matters: a band over sky or road has no rhythm to find.
        score = float(amp[i]) * float(np.std(col))
        if best is None or score > best['score']:
            order = np.argsort(amp)[::-1][:3]
            best = {
                'band': [round(float(y), 3), round(float(y + BAND_H), 3)],
                'cycles': int(round(float(freqs[i]))),
                'peak': round(float(amp[i]), 2),
                'candidates': [[int(round(float(freqs[j]))), round(float(amp[j]), 2)] for j in order],
                'score': round(score, 3),
            }
    assert best is not None
    # Gradability is the height of the whitened peak over the rest of the spectrum, not its
    # margin over the runner-up: a facade whose columns are 24 px wide and whose photo happens to
    # land on a 23 px grid produces two near-equal peaks, and that is a strong signal, not a weak
    # one. What is weak is a band over sky or road, which has no peak at all.
    confidence = best['peak']
    rgb = im.convert('RGB').resize((160, 160))
    pal = rgb.quantize(colors=5, method=Image.MEDIANCUT).getpalette()[: 5 * 3]
    return {
        'image': path.name,
        'frame': [w, h],
        'gradable': confidence >= 2.0,
        'measured_bays': best['cycles'],
        'band': best['band'],
        'peak_power': best['peak'],
        'candidates': best['candidates'],
        'confidence': confidence,
        'palette': ['#%02x%02x%02x' % tuple(pal[i : i + 3]) for i in range(0, 15, 3)],
    }


def main() -> int:
    only = sys.argv[1] if len(sys.argv) > 1 else None
    OUT.mkdir(parents=True, exist_ok=True)
    rows = []
    for stem, ref in MODEL.items():
        if only and only not in stem:
            continue
        hits = sorted(IMAGES.glob(f'{stem}*.jpg')) or sorted(IMAGES.glob(f'*{stem}*.jpg'))
        if not hits:
            rows.append(
                {
                    'model': stem,
                    'kind': ref['kind'],
                    'gradable': False,
                    'image': None,
                    'measured_bays': None,
                    'modelled_lights': ref['lights'],
                    'peak_power': None,
                    'verdict': 'no photograph in the pack to measure',
                    'note': ref['note'],
                }
            )
            continue
        m = measure(hits[0])
        m.update({'model': stem, 'kind': ref['kind'], 'modelled_lights': ref['lights']})
        # The model matches when the measured peak is its column count, is within one of it
        # (a photo cannot always choose between 12 and 13), or when the model's count is one of
        # the three strongest rhythms in the band.
        cands = [c for c, _ in m['candidates']]
        if ref['lights'] is None:
            m['verdict'] = 'no photograph in the pack to measure'
        elif not m['gradable']:
            m['verdict'] = 'band too weak to grade the model on'
        elif abs(m['measured_bays'] - ref['lights']) <= 1 or ref['lights'] in cands:
            m['verdict'] = 'matches'
        else:
            delta = m['measured_bays'] - ref['lights']
            m['verdict'] = f"model is {'coarser' if delta > 0 else 'finer'} by {abs(delta)} columns"
        m['note'] = ref['note']
        (OUT / f'{stem}.json').write_text(json.dumps(m, indent=2) + '\n')
        rows.append(m)
    (OUT / 'metrics.json').write_text(json.dumps(rows, indent=2) + '\n')
    for r in rows:
        print(
            f"{r['model']:12s} modelled {str(r.get('modelled_lights')) if r.get('modelled_lights') else '-':>3}  measured "
            f"{r.get('measured_bays') if r.get('measured_bays') is not None else '-':>3}  peak "
            f"{r.get('peak_power') if r.get('peak_power') is not None else '-':>4}  {r['verdict']}"
        )
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
