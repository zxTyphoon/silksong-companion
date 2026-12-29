// Reads a Silksong save and answers "does the player have this?". No page code in here, so test.mjs can run it.

const KEY = new TextEncoder().encode("UKu52ePUBwetZ9wNX88o54dnfKRu0T1l");

// The save is a .NET-serialised string: base64 of AES-256-ECB encrypted JSON.
export async function decodeSave(bytes) {
  let pos = 22, length = 0, shift = 0, byte;
  do { byte = bytes[pos++]; length |= (byte & 127) << shift; shift += 7; } while (byte & 128);
  const text = new TextDecoder("latin1").decode(bytes.subarray(pos, pos + length));
  const data = Uint8Array.from(atob(text), c => c.charCodeAt(0));
  if (!data.length || data.length % 16) throw new Error("incomplete save file");
  // Browsers only offer CBC. Add a valid padding block, decrypt, then undo CBC's chaining to get ECB.
  const key = await crypto.subtle.importKey("raw", KEY, "AES-CBC", false, ["encrypt", "decrypt"]);
  const pad = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-CBC", iv: data.slice(-16) }, key, new Uint8Array(0)));
  const joined = new Uint8Array(data.length + 16);
  joined.set(data); joined.set(pad, data.length);
  const out = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-CBC", iv: new Uint8Array(16) }, key, joined));
  for (let i = 16; i < out.length; i++) out[i] ^= data[i - 16];
  return JSON.parse(new TextDecoder().decode(out.subarray(0, out.length - out[out.length - 1])));
}

// A check is a small rule from data.json, for example {"flag": "hasDash"} or {"any": [...]}.
export function readSave(save) {
  const player = save.playerData;
  const world = new Set((save.sceneData?.persistentBools?.serializedList ?? []).filter(e => e.Value).map(e => `${e.SceneName}|${e.ID}`.toLowerCase()));
  const lists = new Map();
  const entry = (list, name) => {
    if (!lists.has(list)) lists.set(list, new Map((player[list]?.savedData ?? []).map(e => [e.Name, e.Data])));
    return lists.get(list).get(name);
  };
  const enough = (value, min) => min === undefined ? !!value : value >= min;
  const has = check => {
    if (check.any) return check.any.some(has);
    if (check.all) return check.all.every(has);
    if (check.not) return !has(check.not);
    if (check.flag) return enough(player[check.flag], check.min);
    if (check.list) return [check.field].flat().some(field => enough(entry(check.list, check.name)?.[field], check.min));
    if (check.scene) return world.has(`${check.scene}|${check.id}`.toLowerCase());
    throw new Error("Unknown check: " + JSON.stringify(check));
  };
  const kills = new Map((player.EnemyJournalKillData?.list ?? []).map(e => [e.Name, e.Record.Kills]));
  return {
    has,
    kills: name => kills.get(name) ?? 0,
    amount: (list, name) => entry(list, name)?.Amount ?? 0,
    act3: !!player.blackThreadWorld,
    steelSoul: player.permadeathMode === 1,
    percent: Math.round(player.completionPercentage ?? 0),
    hours: Math.floor((player.playTime ?? 0) / 3600),
  };
}
