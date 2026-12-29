"""Draw the maps and icons from your own copy of Hollow Knight: Silksong.

The artwork belongs to Team Cherry, so it is not part of this repository. This script reads it
from your installed game and writes it into art/. It only reads the game's files and never
changes them.

Usage: python make_art.py ["path to the Hollow Knight Silksong folder"]
"""
import json
import re
import sys
import warnings
from pathlib import Path

import UnityPy
from PIL import Image

HERE = Path(__file__).resolve().parent
ART = HERE / "art"
GAME = "Hollow Knight Silksong"
ATLAS = "atlases_assets_assets/sprites/_atlases/{}.spriteatlas.bundle"
DATA = "dataassets_assets_assets/dataassets/{}.bundle"
MAP_BUNDLES = ["maps_assets_all.bundle", ATLAS.format("hornet_map"), ATLAS.format("hornet_map_patch")]
ICON_ATLASES = [
    "journal_enemy_icons", "journal_enemy_icons_patch", "journal_enemy_images", "journal_enemy_images_patch",
    "inventory", "inventory_patch", "inventory_furniture_items", "crest", "wish", "quest_ui", "prompts",
]
# (game file, field that names the picture, folder in art/, largest side in pixels)
ICONS = [
    ("enemyjournal/journalrecords", "iconSprite", "journal", 96),
    ("enemyjournal/journalrecords", "enemySprite", "enemies", 320),
    ("tools/toolitems", "inventorySprite", "tools", 96),
    ("tools/crestitems", "crestSprite", "crests", 128),
    ("collectables/collectableitems", "icon", "items", 96),
    ("collectables/collectableitems", "typeIcon", "items", 96),
    ("collectables/materium", "icon", "materium", 96),
    ("collectables/reelbugs", "icon", "fish", 96),
    ("collectables/fakecollectables", "icon", "upgrades", 96),
    ("shopitems", "itemSprite", "upgrades", 96),
    ("questsystem/types", "icon", "wishes", 96),
    ("questsystem/mainquests", "typeIcon", "wishes", 96),
]
# Pictures that belong to no item, by their own name.
NAMED = {
    "swift-step": "prompt_hornet_silk_dash", "cling-grip": "Wall_Jump_Prompt", "needolin": "Needolin_Prompt",
    "clawline": "prompt_hornet_needle_throw", "silk-soar": "prompt_super_jump", "needle-strike": "prompt_nail_art",
    "sylphsong": "Inv_0029_spell_core_outer_icons_eva_heal", "drifters-cloak": "I_spine_cloak",
    "faydown-cloak": "Hornet_Double_Jump_Prompt", "beastling-call": "bellbeast_melody_prompts",
    "elegy": "melody_prompts_0000_flower", "vesticrest": "UI_tool_slot_extra_sockets_0000_top",
    "flea": "QI_Flea", "silk": "icon_silk_materium",
}
# The bundles leave out the Unity version, so UnityPy has to be told.
UnityPy.config.FALLBACK_UNITY_VERSION = "6000.0.61f1"
warnings.filterwarnings("ignore", message="No valid Unity version found")

SCALE = 100  # pixels per map unit, the size of the original pictures
# The game stacks the islands of Pharloom Bay on one spot, so each one gets its own map.
ISLANDS = {"Undersea", "BlueIsland", "Bay_Fort", "Galleon"}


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
    """The game folder that holds all the asset bundles."""
    if len(sys.argv) > 1:
        games = [Path(sys.argv[1])]
    else:
        games = [library / "steamapps/common" / GAME for library in steam_libraries()]
    for game in games:
        for first in game.glob(f"*_Data/StreamingAssets/aa/*/{MAP_BUNDLES[0]}"):
            return first.parent
    sys.exit(f'Could not find the game. Open a console in {HERE} and run:\n.venv\\Scripts\\python make_art.py "path to the {GAME} folder"')


def slug(name):
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


class Sprites:
    """Pictures from a set of bundles, looked up by their id."""

    def __init__(self, bundles):
        env = UnityPy.load(*map(str, bundles))
        self.files = {name.lower(): file for bundle in env.files.values() for name, file in bundle.files.items() if hasattr(file, "objects")}
        self.sprites = {}
        for file in self.files.values():
            self.sprites.update({key: obj for key, obj in file.objects.items() if obj.type.name == "Sprite"})
        self.cache, self.atlases = {}, {}

    def picture(self, key):
        """The picture with its size in map units and its pivot."""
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


class GameMap(Sprites):
    """The in-game map as a list of room pictures with their position on the map."""

    def __init__(self, folder):
        super().__init__(folder / name for name in MAP_BUNDLES)
        self.objects = next(f.objects for f in self.files.values() if any(o.type.name == "SpriteRenderer" for o in f.objects.values()))
        self.transforms, self.names, self.rooms = {}, {}, []
        root = None
        for key, obj in self.objects.items():
            if obj.type.name in ("Transform", "RectTransform"):
                self.transforms[key] = obj.read_typetree()
            elif obj.type.name == "GameObject":
                self.names[key] = obj.read_typetree()
        for key, transform in self.transforms.items():
            if self.game_object(transform)["m_Name"] == "Game_Map_Hornet":
                root = key
        self.walk(root, 0, 0, 1, 1, [])
        self.rooms.sort(key=lambda room: room["order"])

    def game_object(self, transform):
        return self.names[transform["m_GameObject"]["m_PathID"]]

    def walk(self, key, x, y, scale_x, scale_y, parents):
        for child in self.transforms[key]["m_Children"]:
            transform = self.transforms[child["m_PathID"]]
            game_object, move, scale = self.game_object(transform), transform["m_LocalPosition"], transform["m_LocalScale"]
            here = (x + move["x"] * scale_x, y + move["y"] * scale_y, scale_x * scale["x"], scale_y * scale["y"])
            self.add_room(game_object, *here, parents)
            self.walk(child["m_PathID"], *here, parents + [game_object["m_Name"]])

    def add_room(self, game_object, x, y, scale_x, scale_y, parents):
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
        area = parents[0]
        layer = "kelp" if area == "Kelp_Forest" else "main"
        if area in ISLANDS:
            layer = next((name for name in parents[1:] if name.startswith("Bay_")), area).lower()
        self.rooms.append({
            "name": game_object["m_Name"].lower(), "layer": layer,
            "left": x - pivot[0] * width, "bottom": y - pivot[1] * height, "width": width, "height": height,
            "image": image, "color": (color["r"], color["g"], color["b"]), "order": renderer["m_SortingOrder"],
        })


def draw(game_map, layer, frame):
    left, top, width, height = frame
    picture = Image.new("RGBA", (round(width * SCALE), round(height * SCALE)))
    for room in game_map.rooms:
        if room["layer"] != layer:
            continue
        size = max(1, round(room["width"] * SCALE)), max(1, round(room["height"] * SCALE))
        image = room["image"] if room["image"].size == size else room["image"].resize(size, Image.LANCZOS)
        *channels, alpha = image.split()
        channels = [c.point(lambda v, k=k: round(v * k)) for c, k in zip(channels, room["color"])]
        corner = round((room["left"] - left) * SCALE), round((top - room["bottom"] - room["height"]) * SCALE)
        # Invisible borders can reach outside the frame, and the target corner must not be negative.
        cut = max(0, -corner[0]), max(0, -corner[1])
        if cut[0] < size[0] and cut[1] < size[1] and corner[0] < picture.width and corner[1] < picture.height:
            picture.alpha_composite(Image.merge("RGBA", (*channels, alpha)), (max(0, corner[0]), max(0, corner[1])), cut)
    return picture


def draw_maps(folder, layers):
    game_map = GameMap(folder)
    (ART / "maps").mkdir(parents=True, exist_ok=True)
    # The main map comes last: once it is there, everything counts as drawn.
    for number, (layer, info) in enumerate(reversed(layers.items()), 1):
        draw(game_map, layer, info["frame"]).save(ART / "maps" / f"{layer}.webp", quality=85, method=2)
        print(f"\r{number} of {len(layers)} maps", end="", flush=True)
    print()


def save_icon(sprites, key, name, side):
    image = sprites.picture(key)[0]
    image = image.crop(image.getbbox() or (0, 0, 1, 1))
    image.thumbnail((side, side), Image.LANCZOS)
    image.save(ART / f"{name}.webp", quality=85, method=2)


def draw_icons(folder):
    sprites = Sprites([folder / ATLAS.format(name) for name in ICON_ATLASES] + [folder / DATA.format(name) for name in dict.fromkeys(i[0] for i in ICONS)])
    count = 0
    for source, field, target, side in ICONS:
        (ART / target).mkdir(parents=True, exist_ok=True)
        for bundle in UnityPy.load(str(folder / DATA.format(source))).files.values():
            for file in bundle.files.values():
                for obj in getattr(file, "objects", {}).values():
                    if obj.type.name != "MonoBehaviour":
                        continue
                    item = obj.read_typetree()
                    # Some tools change their look, for example when they are used up: show the full one.
                    look = item.get("fullState") or item.get("onState") or (item.get("states") or [{}])[0]
                    key = (item.get(field) or look.get("InventorySprite") or {}).get("m_PathID")
                    if not key or key not in sprites.sprites or not item["m_Name"]:
                        continue
                    save_icon(sprites, key, f"{target}/{slug(item['m_Name'])}", side)
                    count += 1
        print(f"\r{count} icons", end="", flush=True)
    by_name = {sprite.peek_name(): key for key, sprite in sprites.sprites.items()}
    for name, sprite in NAMED.items():
        if sprite in by_name:
            save_icon(sprites, by_name[sprite], f"upgrades/{name}", 96)
    print()


def main():
    folder = find_bundles()
    print("Reading the artwork from", folder)
    draw_icons(folder)
    draw_maps(folder, json.loads((HERE / "web/data.json").read_text(encoding="utf-8"))["layers"])
    print("Done. Refresh the companion to see the pictures.")


if __name__ == "__main__":
    main()
