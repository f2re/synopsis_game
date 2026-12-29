"""Compile the station's daylight and moonlight ramps on the source pixel grid."""
from __future__ import annotations

from PIL import Image, ImageChops, ImageFilter


def ramp(samples: list[list[int]]) -> list[int]:
    """Piecewise linear RGB ramp indexed by a single 8-bit channel."""
    if (not samples
            or any(len(row) != 4 or any(type(v) is not int or not 0 <= v <= 255 for v in row)
                   for row in samples)
            or samples[0][0] != 0 or samples[-1][0] != 255):
        raise ValueError("R09 palette ramps need [index,r,g,b] from 0 to 255")
    table = [[samples[0][c]] for c in (1, 2, 3)]
    for start, end in zip(samples, samples[1:]):
        width = end[0] - start[0]
        if width <= 0:
            raise ValueError("R09 palette knots must increase")
        for values, a, b in zip(table, start[1:], end[1:]):
            values.extend((a * (width - i) + b * i + width // 2) // width for i in range(1, width + 1))
    return table[0] + table[1] + table[2]


def mapped(index: Image.Image, table: list[int]) -> Image.Image:
    return Image.merge("RGB", (index,) * 3).point(table)


class StationPalette:
    def __init__(self, profile: dict, regions: list[dict], windows: Image.Image, guide: Image.Image,
                 sky: Image.Image, water: Image.Image):
        self.sky = sky
        self.water = water
        if profile["kind"] != "baltic-light-v1":
            raise ValueError("Unknown R09 palette")
        self.tables = {phase: {name: ramp(values) for name, values in profile[phase].items()}
                       for phase in ("day", "night")}
        if not set(profile["warmWindows"]) <= {r["role"] for r in regions if r["maskRole"] == "window-light-mask"}:
            raise ValueError("R09 palette requires named windows")
        self.warm = Image.new("L", windows.size)
        for region in regions:
            if region["role"] in profile["warmWindows"] and region["maskRole"] == "window-light-mask":
                x, y, w, h = region["sourceBounds"]
                self.warm.paste(windows.crop((x, y, x + w, y + h)), (x, y))

        # Sample only low-frequency light from the registered SpriteCook guide.
        # Warm spill follows its lamps and stairs without importing any geometry.
        red, _, blue, _ = guide.resize(windows.size, Image.Resampling.BOX).filter(ImageFilter.GaussianBlur(2)).split()
        self.spill = ImageChops.subtract(red, blue).point(lambda diff: diff * 4)
        self.screens = Image.new("L", windows.size)
        for x, y, w, h in profile["coolScreens"]:
            if min(x, y) < 0 or min(w, h) <= 0 or x + w > windows.width or y + h > windows.height:
                raise ValueError("R09 light outside the station canvas")
            self.screens.paste(255, (x, y, x + w, y + h))

    def apply(self, source: Image.Image, role: str, night: bool) -> Image.Image:
        tables = self.tables["night" if night else "day"]
        red, green, _, alpha = source.split()
        # Tone the original luminance, then restore the local pigment.
        # The matrix acts on differences only. Gray input stays neutral.
        value = source.convert("L")
        base = mapped(value, tables["stone"])
        pigment = source.convert("RGB").convert("RGB", (
            1.05, -.85, -.20, 128,
            -.45, .65, -.20, 128,
            -.80, -.38, 1.18, 128,
        ))
        rgb = ImageChops.add(base, pigment, offset=-128)
        # Keep the common terrain colour on the one-pixel bleeds at the
        # sky and water boundaries, even on a fractional camera zoom.
        if role in {"sky", "clouds"}:
            # Red separates cloud highlights from the clear blue ramp.
            rgb.paste(mapped(red, tables["sky"]), mask=self.sky)
        elif role == "water":
            rgb.paste(mapped(green, tables["water"]), mask=self.water)
        elif role == "architecture-ground":
            if night:
                spill = self.spill.resize(source.size, Image.Resampling.NEAREST)
                rgb.paste(mapped(value, tables["spill"]), mask=spill)
                screens = self.screens.resize(source.size, Image.Resampling.NEAREST)
                rgb.paste(mapped(value, tables["screen"]), mask=screens)
            warm = self.warm.resize(source.size, Image.Resampling.NEAREST)
            rgb.paste(mapped(value, tables["amber"]), mask=warm)
        # The PNGs use binary alpha with canonical transparent black padding.
        rgb.paste((0, 0, 0), (0, 0, *source.size), ImageChops.invert(alpha))
        rgb.putalpha(alpha)
        return rgb
