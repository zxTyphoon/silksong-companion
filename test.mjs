// Checks the data file and the save reader. Run: node test.mjs
import assert from "node:assert/strict";
import { createCipheriv } from "node:crypto";
import { readFileSync } from "node:fs";
import { decodeSave, readSave } from "./web/save.js";

const data = JSON.parse(readFileSync(new URL("web/data.json", import.meta.url)));

// A tiny save, encrypted the way the game does it, must survive decoding.
const tiny = {
  playerData: {
    hasDash: true, nailUpgrades: 2, blackThreadWorld: false, completionPercentage: 12, playTime: 7300, permadeathMode: 0,
    Tools: { savedData: [{ Name: "Compass", Data: { IsUnlocked: true } }, { Name: "Tack", Data: { IsUnlocked: false } }] },
    EnemyJournalKillData: { list: [{ Name: "Clam Goomba", Record: { Kills: 6, HasBeenSeen: true } }] },
  },
  sceneData: { persistentBools: { serializedList: [{ SceneName: "Bone_01", ID: "Heart Piece", Value: true }, { SceneName: "Bone_02", ID: "Heart Piece", Value: false }] } },
};
const cipher = createCipheriv("aes-256-ecb", "UKu52ePUBwetZ9wNX88o54dnfKRu0T1l", null);
const text = Buffer.from(Buffer.concat([cipher.update(JSON.stringify(tiny)), cipher.final()]).toString("base64"));
const length = [];
for (let left = text.length; ; left >>= 7) { length.push(left > 127 ? left & 127 | 128 : left); if (left < 128) break; }
const save = readSave(await decodeSave(new Uint8Array(Buffer.concat([Buffer.alloc(22), Buffer.from(length), text]))));

const compass = { list: "Tools", name: "Compass", field: "IsUnlocked" }, tack = { ...compass, name: "Tack" }, unknown = { ...compass, name: "Nothing" };
assert(save.has({ flag: "hasDash" }) && !save.has({ flag: "hasWalljump" }));
assert(save.has({ flag: "nailUpgrades", min: 2 }) && !save.has({ flag: "nailUpgrades", min: 3 }));
assert(save.has(compass) && !save.has(tack) && !save.has(unknown));
assert(save.has({ any: [tack, compass] }) && !save.has({ all: [tack, compass] }) && save.has({ not: tack }));
assert(save.has({ scene: "bone_01", id: "Heart Piece" }) && !save.has({ scene: "Bone_02", id: "Heart Piece" }));
assert.equal(save.kills("Clam Goomba"), 6);
assert.equal(save.kills("Clam Air"), 0);
assert.throws(() => save.has({ typo: 1 }));

// Every item has a usable rule and every place lies on its map.
const keys = new Set();
const onMap = (spot, name) => {
  assert(spot.a, `${name}: a place without an area`);
  if (!spot.l) return; // a place that no map shows
  const [left, top, width, height] = data.layers[spot.l].frame;
  assert(spot.x >= left && spot.x <= left + width && spot.y <= top && spot.y >= top - height, `${name}: outside the ${spot.l} map`);
  assert(!spot.r || data.rooms[spot.r], `${name}: unknown room ${spot.r}`);
};
for (const item of data.items) {
  const key = `${item.tab}/${item.id}`;
  assert(!keys.has(key), `${key} is there twice`);
  keys.add(key);
  assert(item.name && item.group, `${key}: no name or group`);
  if (item.tab === "journal") assert(item.need > 0, `${key}: no kill count`); else { save.has(item.check); assert(item.how, `${key}: no description`); }
  item.places.forEach(spot => onMap(spot, key));
  assert(!/'/.test(item.name + (item.how ?? item.note ?? "")), `${key}: straight apostrophe, the rest uses ’`);
}
assert.equal(data.items.filter(i => i.tab === "journal").length, 265);
assert.equal(data.fish.length, 60);
for (const [, name] of data.fish) assert(Object.values(data.pools).some(pool => pool.fish[name]), `${name}: no pool`);
for (const [id, pool] of Object.entries(data.pools)) onMap(pool.spot, id);
console.log(`Fine: ${data.items.length} items, ${data.fish.length} fish, ${Object.keys(data.pools).length} pools.`);
