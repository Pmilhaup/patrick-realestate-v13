"""Web sizes for one listing page's photographs.

    python tools/listing_media.py <photos-dir> <slug-folder> [--hero N]

<photos-dir> holds the deal's approved photographs (JPEG or PNG), named so that a plain sort gives the
page order. Nothing from that folder is committed: only the web files written here are.
Writes public/media/listings/<slug-folder>/ :
    01..NN-2000.webp and -1000.webp   (or the original width when narrower than 2000)
    hero-800/1280/1920 .avif + .webp  (from photo 01, or --hero N)
    og.jpg                            (1200 x 630 social card)
and adds their sizes to src/data/media.json under listings/<slug-folder>/NN and .../hero.
EXIF (camera, location) is dropped from every output. Needs Pillow with AVIF support (Pillow 11+).
"""
import json, os, sys
from PIL import Image, ImageOps

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

def main():
    args = sys.argv[1:]
    hero_n = 1
    if "--hero" in args:
        i = args.index("--hero"); hero_n = int(args[i + 1]); del args[i:i + 2]
    if len(args) != 2:
        sys.exit(__doc__)
    src, slug = args
    folder = f"listings/{slug}"
    out = os.path.join(ROOT, "public", "media", folder)
    os.makedirs(out, exist_ok=True)
    media_path = os.path.join(ROOT, "src", "data", "media.json")
    media = json.load(open(media_path))
    files = sorted(f for f in os.listdir(src) if f.lower().endswith((".jpg", ".jpeg", ".png")))
    if not files:
        sys.exit("no photographs in " + src)
    opened = []
    for i, f in enumerate(files, 1):
        n = f"{i:02d}"
        im = ImageOps.exif_transpose(Image.open(os.path.join(src, f))).convert("RGB")
        opened.append(im)
        sizes = []
        for w in ([2000, 1000] if im.width >= 2000 else [im.width, 1000]):
            h = round(im.height * w / im.width)
            (im.resize((w, h), Image.LANCZOS) if w != im.width else im).save(f"{out}/{n}-{w}.webp", quality=78, method=6)
            sizes.append([w, h])
        media[f"{folder}/{n}"] = {"w": sizes[0][0], "h": sizes[0][1], "sizes": sizes}
    hero = opened[hero_n - 1]
    for w in (800, 1280, 1920):
        h = round(hero.height * w / hero.width)
        r = hero.resize((w, h), Image.LANCZOS)
        r.save(f"{out}/hero-{w}.webp", quality=80, method=6)
        r.save(f"{out}/hero-{w}.avif", quality=60)
    hh = round(hero.height * 1920 / hero.width)
    media[f"{folder}/hero"] = {"w": 1920, "h": hh, "sizes": [[1920, hh]]}
    ImageOps.fit(hero, (1200, 630), Image.LANCZOS, centering=(0.5, 0.55)).save(
        f"{out}/og.jpg", quality=84, optimize=True, progressive=True)
    with open(media_path, "w") as fh:
        json.dump(media, fh, indent=1)
    print(f"{len(files)} photographs -> public/media/{folder}/ ; media.json updated")

if __name__ == "__main__":
    main()
