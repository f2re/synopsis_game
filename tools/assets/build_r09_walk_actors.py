#!/usr/bin/env python3
"""Export the station gait at the R09 architecture pitch.

The editable inputs are the original costume cels and eight foot-contact
poses. Reuse the pose renderer before its R08-only 16×24 reduction. This
build never writes to the R08 source, manifest or exported strips.
"""
import argparse
import json
from pathlib import Path

from PIL import Image

from build_characters_r01 import ROOT, canonical_png, save, versioned_png_url
from build_r08_walk_actors import SOURCE, author

RUNTIME_MANIFEST = ROOT / 'packages/world-engine/src/assets/characters/r09-walk.json'
PUBLIC = Path('apps/web/public/hub/characters/r09')
GENERATED = Path('assets/generated/characters/station-r09')


def build(check: bool) -> None:
    spec = json.loads((SOURCE / 'walk-poses.json').read_text(encoding='utf-8'))
    spec['artPixelSize'] = 1
    costumes = json.loads((ROOT / spec['sourceManifest']).read_text(encoding='utf-8'))
    sources = {actor['name']: actor for actor in costumes['actors']}
    width, height = spec['frameSize']
    if (width, height) != (32, 48) or spec['pivot'] != [16, 46] or len(spec['steps']) != 8:
        raise ValueError('Check R09 costume dimensions, pivot and gait before re-export')
    clips = {}
    for actor in spec['actors']:
        name = actor['name']
        source = sources[name]
        frames = author(actor, source, spec)
        sheet = Image.new('RGBA', (width * len(frames), height))
        for index, frame in enumerate(frames):
            box = frame.getbbox()
            if frame.size != (width, height) or not box or box[3] != spec['pivot'][1]:
                raise ValueError(f'{name} walk frame {index}: wrong frame size or sole line')
            # A 32×48 header alone can hide a pre-doubled 16×24 drawing.
            pixels = frame.load()
            if not any(pixels[x, y] != pixels[x & ~1, y & ~1]
                       for y in range(height) for x in range(width)):
                raise ValueError(f'{name} walk frame {index}: doubled art pixels')
            sheet.paste(frame, (index * width, 0))
        filename = f'{name}-walk.png'
        data = canonical_png(sheet)
        for directory in (PUBLIC, GENERATED):
            save(ROOT / directory / filename, data, check)
        clips[f"{source['id']}.walk"] = {
            'assetId': f'character.r09.{name}.walk',
            'url': versioned_png_url(f'/hub/characters/r09/{filename}', sheet),
            'frameWidth': width,
            'frameHeight': height,
            'frameCount': len(frames),
            'durationsMs': [spec['durationMs']] * len(frames),
            'facing': 'right',
        }
    manifest = {'cycleDistancePx': spec['cycleDistancePx'], 'clips': clips}
    save(RUNTIME_MANIFEST, (json.dumps(manifest, indent=2) + '\n').encode(), check)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true')
    build(parser.parse_args().check)
