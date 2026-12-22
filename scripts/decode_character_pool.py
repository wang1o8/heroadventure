"""
Streaming Odin Serializer Binary Decoder with full reference ID resolution
specifically optimized for D:\\hero_assets\\Config\\json\\CharacterPoolData.json (35 MB binary).

Extracts exact mapping: Character Name -> { uid, model/spriteId, portrait, sex, title, camp, faction }
into public/data/character_pool_map.json!
"""
from __future__ import annotations

import json
import struct
from pathlib import Path
from typing import Any

ROOT = Path(r"D:\hero_assets")
SRC = ROOT / "Config" / "json" / "CharacterPoolData.json"
OUT = ROOT / "web-game" / "public" / "data" / "character_pool_map.json"


class OdinRefDecoder:
    def __init__(self, data: bytes) -> None:
        self.data = data
        self.pos = 0
        self.length = len(data)
        self.types: dict[int, str] = {}
        self.refs: dict[int, Any] = {}

    def u8(self) -> int:
        v = self.data[self.pos]
        self.pos += 1
        return v

    def fmt(self, f: str) -> Any:
        sz = struct.calcsize(f)
        v = struct.unpack_from(f, self.data, self.pos)[0]
        self.pos += sz
        return v

    def read_str(self) -> str:
        flag = self.u8()
        n = self.fmt("<i")
        if flag == 0:
            s = self.data[self.pos : self.pos + n].decode("latin1")
            self.pos += n
            return s
        b = n * 2
        s = self.data[self.pos : self.pos + b].decode("utf-16le", errors="replace")
        self.pos += b
        return s

    def read_type(self) -> str:
        tag = self.u8()
        if tag == 0x2F:
            tid = self.fmt("<i")
            tn = self.read_str()
            self.types[tid] = tn
            return tn
        if tag == 0x30:
            tid = self.fmt("<i")
            return self.types.get(tid, f"Type#{tid}")
        if tag in (0x31, 0x2E):
            return "null"
        raise ValueError(f"Bad type tag 0x{tag:02x} at {self.pos - 1}")

    def parse(self) -> Any:
        stack: list[tuple[str, Any]] = []
        root: Any = None

        def attach(name: str | None, val: Any) -> None:
            nonlocal root
            if not stack:
                root = val
                return
            kind, container = stack[-1]
            if kind == "arr":
                container.append(val)
            else:
                container[name if name is not None else f"_{len(container)}"] = val

        while self.pos < self.length:
            b = self.u8()
            if b == 0x31:
                break
            elif b == 0x01:
                name = self.read_str()
                tn = self.read_type()
                nid = self.fmt("<i")
                obj: dict[str, Any] = {}
                if nid >= 0:
                    self.refs[nid] = obj
                attach(name, obj)
                stack.append(("obj", obj))
            elif b == 0x02:
                _tn = self.read_type()
                nid = self.fmt("<i")
                obj = {}
                if nid >= 0:
                    self.refs[nid] = obj
                attach(None, obj)
                stack.append(("obj", obj))
            elif b == 0x03:
                name = self.read_str()
                _tn = self.read_type()
                obj = {}
                attach(name, obj)
                stack.append(("obj", obj))
            elif b == 0x04:
                _tn = self.read_type()
                obj = {}
                attach(None, obj)
                stack.append(("obj", obj))
            elif b == 0x05:
                if stack:
                    stack.pop()
            elif b == 0x06:
                _alen = self.fmt("<q")
                arr: list[Any] = []
                if stack and stack[-1][0] == "obj" and "__items" not in stack[-1][1]:
                    stack[-1][1]["__items"] = arr
                else:
                    attach(None, arr)
                stack.append(("arr", arr))
            elif b == 0x07:
                if stack:
                    stack.pop()
            elif b == 0x08:
                alen = self.fmt("<i")
                esz = self.fmt("<i")
                self.pos += alen * esz
                attach(None, None)
            elif b == 0x09:
                name = self.read_str()
                rid = self.fmt("<i")
                attach(name, self.refs.get(rid))
            elif b == 0x0A:
                rid = self.fmt("<i")
                attach(None, self.refs.get(rid))
            elif b == 0x0B:
                attach(self.read_str(), None)
                self.fmt("<i")
            elif b == 0x0C:
                self.fmt("<i")
                attach(None, None)
            elif b == 0x0F:
                attach(self.read_str(), self.fmt("<b"))
            elif b == 0x10:
                attach(None, self.fmt("<b"))
            elif b == 0x11:
                attach(self.read_str(), self.fmt("<B"))
            elif b == 0x12:
                attach(None, self.fmt("<B"))
            elif b == 0x13:
                attach(self.read_str(), self.fmt("<h"))
            elif b == 0x14:
                attach(None, self.fmt("<h"))
            elif b == 0x15:
                attach(self.read_str(), self.fmt("<H"))
            elif b == 0x16:
                attach(None, self.fmt("<H"))
            elif b == 0x17:
                attach(self.read_str(), self.fmt("<i"))
            elif b == 0x18:
                attach(None, self.fmt("<i"))
            elif b == 0x19:
                attach(self.read_str(), self.fmt("<I"))
            elif b == 0x1A:
                attach(None, self.fmt("<I"))
            elif b == 0x1B:
                attach(self.read_str(), self.fmt("<q"))
            elif b == 0x1C:
                attach(None, self.fmt("<q"))
            elif b == 0x1D:
                attach(self.read_str(), self.fmt("<Q"))
            elif b == 0x1E:
                attach(None, self.fmt("<Q"))
            elif b == 0x1F:
                attach(self.read_str(), round(self.fmt("<f"), 4))
            elif b == 0x20:
                attach(None, round(self.fmt("<f"), 4))
            elif b == 0x21:
                attach(self.read_str(), round(self.fmt("<d"), 4))
            elif b == 0x22:
                attach(None, round(self.fmt("<d"), 4))
            elif b in (0x23, 0x24):
                if b == 0x23:
                    self.read_str()
                self.pos += 16
                attach(None, None)
            elif b == 0x25:
                attach(self.read_str(), chr(self.fmt("<H")))
            elif b == 0x26:
                attach(None, chr(self.fmt("<H")))
            elif b == 0x27:
                attach(self.read_str(), self.read_str())
            elif b == 0x28:
                attach(None, self.read_str())
            elif b in (0x29, 0x2A):
                if b == 0x29:
                    self.read_str()
                self.pos += 16
                attach(None, None)
            elif b == 0x2B:
                attach(self.read_str(), bool(self.u8()))
            elif b == 0x2C:
                attach(None, bool(self.u8()))
            elif b == 0x2D:
                attach(self.read_str(), None)
            elif b == 0x2E:
                attach(None, None)
            elif b == 0x32:
                self.read_str()
                self.pos += 16
            elif b == 0x33:
                self.pos += 16
            else:
                raise ValueError(f"Unknown opcode 0x{b:02x} at {self.pos - 1}/{self.length}")
        return root


def main() -> None:
    print(f"[INFO] Loading {SRC} ...")
    raw_json = json.loads(SRC.read_text(encoding="utf-8"))
    sb = bytes(raw_json["serializationData"]["SerializedBytes"])
    print(f"[INFO] Decoding {len(sb):,} Odin bytes with ref resolution ...")
    dec = OdinRefDecoder(sb)
    root = dec.parse()

    items = root.get("__items", []) if isinstance(root, dict) else []
    print(f"[OK] Decoded {len(items)} CharacterPoolData records!")

    # Print sample keys from first valid record
    for it in items:
        if isinstance(it, dict) and isinstance(it.get("$v"), dict):
            print("Sample record keys:", list(it["$v"].keys())[:30])
            print("Sample $k:", it.get("$k"))
            break

    # Extract compact map: name -> key visual/model/portrait fields
    WANT_NAMES = {
        "燕歌行", "村长", "花四娘", "王大锤", "白头翁", "刘十八",
        "洪小七", "包打听", "樵夫", "渔翁", "车夫", "无名小村车夫",
        "洛千雪", "华青青", "赵行者", "大梁城车夫",
    }
    found: dict[str, dict] = {}
    all_compact: dict[str, dict] = {}

    for it in items:
        if not isinstance(it, dict):
            continue
        k = str(it.get("$k", ""))
        v = it.get("$v")
        if not isinstance(v, dict):
            continue
        compact = {
            "uid": v.get("Uid"),
            "uname": v.get("UName"),
            "AvatarR": (v.get("AvatarR") or {}).get("__items", []),
            "model": ((v.get("AvatarR") or {}).get("__items") or [None])[0],
            "Portait": v.get("Portait"),
            "portrait": v.get("Portait"),
            "idle": v.get("IdleAnims"),
            "sex": v.get("Sex") or v.get("Gender"),
            "surname": v.get("SurName"),
            "given": v.get("GivenName"),
            "stranger": v.get("NameAsStranger"),
            "name": v.get("NameAsString") or v.get("Name"),
        }
        all_compact[k] = compact
        if k in WANT_NAMES or any(w in k for w in ("村长", "花四娘", "王大锤", "白头翁", "刘十八", "洪小七", "包打听", "洛千雪", "华青青", "燕歌行", "樵夫", "渔翁", "车夫")):
            found[k] = {**{fk: fv for fk, fv in v.items() if isinstance(fv, (int, float, str, bool, type(None)))}}

    print(f"\n[OK] Matched {len(found)} key village/story NPCs:")
    for name, rec in sorted(found.items())[:25]:
        interesting = {
            fk: fv for fk, fv in rec.items()
            if any(w in fk.lower() for w in ("uid", "name", "model", "port", "head", "anim", "avatar", "sex", "gender", "camp", "icon", "prefab", "res", "body", "pic", "img", "art"))
        }
        print(f"  {name}: {interesting}")

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(all_compact, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"[OK] Saved {len(all_compact)} characters -> {OUT} ({OUT.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
