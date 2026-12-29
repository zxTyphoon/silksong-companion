"""Draw the pool maps from your own copy of Hollow Knight: Silksong.

The map artwork belongs to Team Cherry, so it is not part of this repository. This script
reads it from your installed game and writes one picture per pool into maps/. It only reads
the game's files and never changes them.

Usage: python make_maps.py ["path to the Hollow Knight Silksong folder"]
"""
import json
import re
import sys
import warnings
from pathlib import Path

import UnityPy
from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
GAME = "Hollow Knight Silksong"
BUNDLES = [
    "maps_assets_all.bundle",
    "atlases_assets_assets/sprites/_atlases/hornet_map.spriteatlas.bundle",
    "atlases_assets_assets/sprites/_atlases/hornet_map_patch.spriteatlas.bundle",
]
# The bundles leave out the Unity version, so UnityPy has to be told.
UnityPy.config.FALLBACK_UNITY_VERSION = "6000.0.61f1"
warnings.filterwarnings("ignore", message="No valid Unity version found")

ISLANDS = {"Undersea", "BlueIsland", "Bay_Fort", "Galleon"}  # the game stacks these on one spot
WIDTH = 800
BACKGROUND = (13, 26, 32)
YELLOW, WHITE, GREY = (255, 214, 92), (255, 255, 255), (150, 165, 170)
ROOM_PART = re.compile(r"_(top|bot|mid|left|right).*$")


def steam_libraries():
    steam = [Path("C:/Program Files (x86)/Steam"), Path.home() / ".steam/steam"]
    try:
        import winreg

        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\Valve\Steam") as key:
            steam.insert(0, Path(winreg.QueryValueEx(key, "SteamPath")[0]))
    except (ImportError, OSError):
        pass
    for folder in steam:
        yield folder
        listing = folder / "steamapps/libraryfolders.vdf"
        if listing.is_file():
            for path in re.findall(r'"path"\s+"([^"]+)"', listing.read_text(encoding="utf-8")):
                yield Path(path.replace("\\\\", "\\"))


def find_bundles():
    if len(sys.argv) > 1:
        games = [Path(sys.argv[1])]
    else:
        games = [library / "steamapps/common" / GAME for library in steam_libraries()]
    for game in games:
        for first in game.glob(f"*_Data/StreamingAssets/aa/*/{BUNDLES[0]}"):
            return [str(first.parent / name) for name in BUNDLES]
    sys.exit(f'Could not find the game. Run: python make_maps.py "path to the {GAME} folder"')


class GameMap:
    """The in-game map as a list of room pictures with their position on the map."""

    def __init__(self, bundles):
        env = UnityPy.load(*bundles)
        self.sprites = {}
        files = [f for bundle in env.files.values() for f in bundle.files.values() if hasattr(f, "objects")]
        for file in files:
            self.sprites.update({k: o for k, o in file.objects.items() if o.type.name == "Sprite"})
        self.objects = next(f.objects for f in files if any(o.type.name == "SpriteRenderer" for o in f.objects.values()))
        self.transforms, self.names, self.cache, self.atlases, self.rooms = {}, {}, {}, {}, []
        root = None
        for key, obj in self.objects.items():
            if obj.type.name in ("Transform", "RectTransform"):
                self.transforms[key] = obj.read_typetree()
            elif obj.type.name == "GameObject":
                self.names[key] = obj.read_typetree()
        for key, transform in self.transforms.items():
            if self.game_object(transform)["m_Name"] == "Game_Map_Hornet":
                root = key
        self.walk(root, 0, 0, 1, 1, None)
        self.rooms.sort(key=lambda room: room["order"])

    def game_object(self, transform):
        return self.names[transform["m_GameObject"]["m_PathID"]]

    def walk(self, key, x, y, scale_x, scale_y, area):
        for child in self.transforms[key]["m_Children"]:
            transform = self.transforms[child["m_PathID"]]
            game_object, move, scale = self.game_object(transform), transform["m_LocalPosition"], transform["m_LocalScale"]
            here = (x + move["x"] * scale_x, y + move["y"] * scale_y, scale_x * scale["x"], scale_y * scale["y"])
            self.add_room(game_object, *here, area)
            self.walk(child["m_PathID"], *here, area or game_object["m_Name"])

    def add_room(self, game_object, x, y, scale_x, scale_y, area):
        renderer = room = None
        for component in game_object["m_Component"]:
            obj = self.objects.get(component["component"]["m_PathID"])
            if obj and obj.type.name == "SpriteRenderer":
                renderer = obj.read_typetree()
            elif obj and obj.type.name == "MonoBehaviour":
                data = obj.read_typetree()
                if "fullSprite" in data and "initialState" in data:
                    room = data
        if not renderer or not room:
            return
        sprite = renderer["m_Sprite"]["m_PathID"]
        # Rooms that start as a rough sketch (state 1) have a second, full picture. Other rooms
        # may still name one, but the game ignores it, and it can belong to a different room.
        if room["initialState"] == 1 and room["fullSprite"]["m_PathID"] in self.sprites:
            sprite = room["fullSprite"]["m_PathID"]
        if sprite not in self.sprites:
            return
        image, units, pivot = self.picture(sprite)
        width, height = image.width / units * scale_x, image.height / units * scale_y
        color = renderer["m_Color"]
        self.rooms.append({
            "name": game_object["m_Name"].lower(),
            "layer": "islands" if area in ISLANDS else "kelp" if area == "Kelp_Forest" else "main",
            "left": x - pivot[0] * width, "bottom": y - pivot[1] * height, "width": width, "height": height,
            "image": image, "color": (color["r"], color["g"], color["b"]), "order": renderer["m_SortingOrder"],
        })

    def picture(self, key):
        if key not in self.cache:
            sprite = self.sprites[key].read()
            self.use_atlas_once(sprite)
            image = sprite.image.convert("RGBA")
            size = (round(sprite.m_Rect.width), round(sprite.m_Rect.height))
            if image.size != size:  # stored without its empty border: put the border back
                full = Image.new("RGBA", size)
                offset = sprite.m_RD.textureRectOffset
                full.paste(image, (round(offset.x), size[1] - round(offset.y) - image.height))
                image = full
            self.cache[key] = image, sprite.m_PixelsToUnits, (sprite.m_Pivot.x, sprite.m_Pivot.y)
        return self.cache[key]

    def use_atlas_once(self, sprite):
        """Copy the sprite's atlas entry into the sprite itself.

        Otherwise UnityPy reads the whole atlas again for every sprite, which takes most of the time.
        """
        if not sprite.m_SpriteAtlas:
            return
        atlas = sprite.m_SpriteAtlas.deref()
        key = atlas.assets_file.name, atlas.path_id
        if key not in self.atlases:
            self.atlases[key] = {repr(k): v for k, v in atlas.read().m_RenderDataMap}
        entry = self.atlases[key][repr(sprite.m_RenderDataKey)]
        for field in ("texture", "alphaTexture", "textureRect", "textureRectOffset", "settingsRaw"):
            setattr(sprite.m_RD, field, getattr(entry, field))
        sprite.m_SpriteAtlas, sprite.m_AtlasTags = None, []


def load_font(size):
    for name in ("arialbd.ttf", "Arial Bold.ttf", "LiberationSans-Bold.ttf", "DejaVuSans-Bold.ttf"):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            pass
    return ImageFont.load_default(size)


def draw(game_map, spot, benches, labels, big, small):
    pool, bench, layer = spot["pool"], spot["bench"], spot["layer"]
    # Frame the pool and its bench with some space around them.
    center = (pool[0] + bench[0]) / 2, (pool[1] + bench[1]) / 2
    width = max(8.0, abs(pool[0] - bench[0]) + 3.5)
    height = max(4.6, abs(pool[1] - bench[1]) + 2.4)
    width, height = max(width, height * 1.74), max(height, width / 1.74)
    zoom, left, top = WIDTH / width, center[0] - width / 2, center[1] + height / 2
    picture = Image.new("RGBA", (WIDTH, round(height * zoom)), BACKGROUND + (255,))

    def pixel(x, y):
        return (x - left) * zoom, (top - y) * zoom

    def visible(x, y):
        return left < x < left + width and top - height < y < top

    target = ROOM_PART.sub("", spot["room"])
    for room in game_map.rooms:
        x, y = pixel(room["left"], room["bottom"] + room["height"])
        size = max(1, round(room["width"] * zoom)), max(1, round(room["height"] * zoom))
        if room["layer"] != layer or x > WIDTH or y > picture.height or x + size[0] < 0 or y + size[1] < 0:
            continue
        light = 1.25 if ROOM_PART.sub("", room["name"]) == target else 0.5
        *channels, alpha = room["image"].resize(size, Image.LANCZOS).split()
        channels = [c.point(lambda v, k=k * light: min(255, int(v * k))) for c, k in zip(channels, room["color"])]
        sheet = Image.new("RGBA", picture.size)
        sheet.paste(Image.merge("RGBA", (*channels, alpha)), (round(x), round(y)))
        picture.alpha_composite(sheet)

    pen = ImageDraw.Draw(picture)

    def write(x, y, text, font, color):
        length = pen.textlength(text, font=font)
        x = min(max(6, x - length / 2), WIDTH - 6 - length)
        y = min(max(4, y), picture.height - 26)
        pen.text((x, y), text, font=font, fill=color, stroke_width=3, stroke_fill=BACKGROUND)

    def dot(x, y, radius, color):
        pen.ellipse((x - radius, y - radius, x + radius, y + radius), fill=color, outline=BACKGROUND, width=2)

    px, py = pixel(*pool)
    bx, by = pixel(*bench)
    name = "Fish here" if "line" in spot else "Entrance"
    name_half = pen.textlength(name, font=big) / 2
    busy = [(px - 23, py - 23, px + 23, py + 23), (px - name_half - 4, py + 18, px + name_half + 4, py + 48)]

    def clear(x, y, half, tall):
        return not any(x - half < b[2] and x + half > b[0] and y < b[3] and y + tall > b[1] for b in busy)

    for text, label_layer, x, y in labels:
        if label_layer == layer and visible(x, y):
            x, y = pixel(x, y)
            if clear(x, y - 8, pen.textlength(text, font=small) / 2, 18):
                write(x, y - 8, text, small, (170, 190, 196))
    for bench_layer, x, y in benches:
        if bench_layer == layer and visible(x, y) and [x, y] != bench:
            dot(*pixel(x, y), 6, GREY)
    dot(bx, by, 9, WHITE)

    if "line" in spot:
        pen.line((pixel(spot["line"][0], pool[1]), pixel(spot["line"][1], pool[1])), fill=YELLOW, width=7)
    pen.ellipse((px - 19, py - 19, px + 19, py + 19), outline=YELLOW, width=4)
    write(px, py + 22, name, big, YELLOW)

    # Label the bench on a side that is clear of the pool marker.
    half = pen.textlength("Bench", font=big) / 2
    places = [(bx, by - 36), (bx + 16 + half, by - 13), (bx - 16 - half, by - 13), (bx, by - 62), (bx, by + 14)]
    free = [place for place in places if clear(*place, half, 24)]
    write(*(free or places)[0], "Bench", big, WHITE)
    return picture.convert("RGB")


def main():
    bundles = find_bundles()
    print("Reading the map from", Path(bundles[0]).parent)
    game_map = GameMap(bundles)
    data = json.loads((HERE / "positions.json").read_text(encoding="utf-8"))
    folder = HERE / "maps"
    folder.mkdir(exist_ok=True)
    big, small = load_font(20), load_font(15)
    for number, (name, spot) in enumerate(data["maps"].items(), 1):
        draw(game_map, spot, data["benches"], data["labels"], big, small).save(folder / f"{name}.webp", quality=82)
        print(f"\r{number} of {len(data['maps'])} maps", end="", flush=True)
    print("\nDone. Refresh the fish tracker to see the maps.")


if __name__ == "__main__":
    main()
