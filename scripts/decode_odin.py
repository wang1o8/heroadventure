"""
Reusable Odin Serializer Binary Format (SerializedFormat = 0) decoder in pure Python.
Implements Sirenix.Serialization.BinaryEntryType stream parsing for Hero's Adventure Config/json/*.json.
"""
from __future__ import annotations

import json
import struct
import sys
from pathlib import Path
from typing import Any


class OdinBinaryReader:
    def __init__(self, data: bytes) -> None:
        self.data = data
        self.pos = 0
        self.length = len(data)
        self.types: dict[int, str] = {}

    def read_u8(self) -> int:
        v = self.data[self.pos]
        self.pos += 1
        return v

    def read_fmt(self, fmt: str) -> Any:
        sz = struct.calcsize(fmt)
        val = struct.unpack_from(fmt, self.data, self.pos)[0]
        self.pos += sz
        return val

    def read_string(self) -> str:
        # Odin binary string: [byte flag: 0=8bit/ASCII, 1=16bit/UTF-16LE][int32 charCount][bytes]
        flag = self.read_u8()
        char_count = self.read_fmt("<i")
        if char_count < 0:
            raise ValueError(f"Negative string length {char_count} at pos {self.pos}")
        if flag == 0:
            raw = self.data[self.pos : self.pos + char_count]
            self.pos += char_count
            return raw.decode("latin1")
        else:
            byte_count = char_count * 2
            raw = self.data[self.pos : self.pos + byte_count]
            self.pos += byte_count
            return raw.decode("utf-16le", errors="replace")

    def read_type_entry(self) -> str:
        tag = self.read_u8()
        if tag == 0x2F:  # TypeName
            tid = self.read_fmt("<i")
            tname = self.read_string()
            self.types[tid] = tname
            return tname
        elif tag == 0x30:  # TypeID
            tid = self.read_fmt("<i")
            return self.types.get(tid, f"Type#{tid}")
        elif tag == 0x31 or tag == 0x2E:  # UnnamedNull / EndOfStream
            return "null"
        else:
            # Unknown tag; backtrack?
            raise ValueError(f"Unexpected type tag 0x{tag:02x} at pos {self.pos - 1}")

    def parse_value(self, max_items: int | None = None) -> Any:
        """Reads top-level Odin entry stream into Python dicts/lists/primitives."""
        stack: list[tuple[str, Any]] = []
        root: Any = None
        top_array_count = 0

        def attach(name: str | None, val: Any) -> None:
            nonlocal root
            if not stack:
                root = val
                return
            kind, container = stack[-1]
            if kind == "arr":
                container.append(val)
            else:
                if name is None:
                    name = f"_item_{len(container)}"
                container[name] = val

        while self.pos < self.length:
            b = self.read_u8()
            if b == 0x31:  # EndOfStream
                break
            elif b == 0x01:  # NamedStartOfReferenceNode
                name = self.read_string()
                tname = self.read_type_entry()
                _nid = self.read_fmt("<i")
                obj: dict[str, Any] = {"__type": tname.split(",")[0]}
                attach(name, obj)
                stack.append(("obj", obj))
            elif b == 0x02:  # UnnamedStartOfReferenceNode
                tname = self.read_type_entry()
                _nid = self.read_fmt("<i")
                obj = {"__type": tname.split(",")[0]}
                attach(None, obj)
                stack.append(("obj", obj))
            elif b == 0x03:  # NamedStartOfStructNode
                name = self.read_string()
                tname = self.read_type_entry()
                obj = {"__type": tname.split(",")[0]}
                attach(name, obj)
                stack.append(("obj", obj))
            elif b == 0x04:  # UnnamedStartOfStructNode
                tname = self.read_type_entry()
                obj = {"__type": tname.split(",")[0]}
                attach(None, obj)
                stack.append(("obj", obj))
            elif b == 0x05:  # EndOfNode
                if stack:
                    stack.pop()
                    if max_items is not None and len(stack) == 1 and stack[0][0] == "arr":
                        top_array_count += 1
                        if top_array_count >= max_items:
                            break
            elif b == 0x06:  # StartOfArray
                _alen = self.read_fmt("<q")
                arr: list[Any] = []
                if stack and stack[-1][0] == "obj" and "__items" not in stack[-1][1]:
                    stack[-1][1]["__items"] = arr
                else:
                    attach(None, arr)
                stack.append(("arr", arr))
            elif b == 0x07:  # EndOfArray
                if stack:
                    stack.pop()
            elif b == 0x08:  # PrimitiveArray
                alen = self.read_fmt("<i")
                elem_sz = self.read_fmt("<i")
                byte_len = alen * elem_sz
                self.pos += byte_len
                attach(None, f"<prim[{alen}x{elem_sz}]>")
            elif b == 0x09:  # NamedInternalReference
                name = self.read_string()
                rid = self.read_fmt("<i")
                attach(name, f"<ref:{rid}>")
            elif b == 0x0A:  # UnnamedInternalReference
                rid = self.read_fmt("<i")
                attach(None, f"<ref:{rid}>")
            elif b == 0x0B:  # NamedExternalReferenceByIndex
                name = self.read_string()
                idx = self.read_fmt("<i")
                attach(name, f"<ext:{idx}>")
            elif b == 0x0C:  # UnnamedExternalReferenceByIndex
                idx = self.read_fmt("<i")
                attach(None, f"<ext:{idx}>")
            elif b == 0x0F:  # NamedSByte
                attach(self.read_string(), self.read_fmt("<b"))
            elif b == 0x10:  # UnnamedSByte
                attach(None, self.read_fmt("<b"))
            elif b == 0x11:  # NamedByte
                attach(self.read_string(), self.read_fmt("<B"))
            elif b == 0x12:  # UnnamedByte
                attach(None, self.read_fmt("<B"))
            elif b == 0x13:  # NamedShort
                attach(self.read_string(), self.read_fmt("<h"))
            elif b == 0x14:  # UnnamedShort
                attach(None, self.read_fmt("<h"))
            elif b == 0x15:  # NamedUShort
                attach(self.read_string(), self.read_fmt("<H"))
            elif b == 0x16:  # UnnamedUShort
                attach(None, self.read_fmt("<H"))
            elif b == 0x17:  # NamedInt
                attach(self.read_string(), self.read_fmt("<i"))
            elif b == 0x18:  # UnnamedInt
                attach(None, self.read_fmt("<i"))
            elif b == 0x19:  # NamedUInt
                attach(self.read_string(), self.read_fmt("<I"))
            elif b == 0x1A:  # UnnamedUInt
                attach(None, self.read_fmt("<I"))
            elif b == 0x1B:  # NamedLong
                attach(self.read_string(), self.read_fmt("<q"))
            elif b == 0x1C:  # UnnamedLong
                attach(None, self.read_fmt("<q"))
            elif b == 0x1D:  # NamedULong
                attach(self.read_string(), self.read_fmt("<Q"))
            elif b == 0x1E:  # UnnamedULong
                attach(None, self.read_fmt("<Q"))
            elif b == 0x1F:  # NamedFloat
                attach(self.read_string(), round(self.read_fmt("<f"), 4))
            elif b == 0x20:  # UnnamedFloat
                attach(None, round(self.read_fmt("<f"), 4))
            elif b == 0x21:  # NamedDouble
                attach(self.read_string(), round(self.read_fmt("<d"), 4))
            elif b == 0x22:  # UnnamedDouble
                attach(None, round(self.read_fmt("<d"), 4))
            elif b == 0x23:  # NamedDecimal
                name = self.read_string()
                self.pos += 16
                attach(name, "<decimal>")
            elif b == 0x24:  # UnnamedDecimal
                self.pos += 16
                attach(None, "<decimal>")
            elif b == 0x25:  # NamedChar
                attach(self.read_string(), chr(self.read_fmt("<H")))
            elif b == 0x26:  # UnnamedChar
                attach(None, chr(self.read_fmt("<H")))
            elif b == 0x27:  # NamedString
                attach(self.read_string(), self.read_string())
            elif b == 0x28:  # UnnamedString
                attach(None, self.read_string())
            elif b == 0x29:  # NamedGuid
                name = self.read_string()
                self.pos += 16
                attach(name, "<guid>")
            elif b == 0x2A:  # UnnamedGuid
                self.pos += 16
                attach(None, "<guid>")
            elif b == 0x2B:  # NamedBoolean
                attach(self.read_string(), bool(self.read_u8()))
            elif b == 0x2C:  # UnnamedBoolean
                attach(None, bool(self.read_u8()))
            elif b == 0x2D:  # NamedNull
                attach(self.read_string(), None)
            elif b == 0x2E:  # UnnamedNull
                attach(None, None)
            elif b == 0x32:  # NamedExternalReferenceByGuid
                name = self.read_string()
                self.pos += 16
                attach(name, "<extguid>")
            elif b == 0x33:  # UnnamedExternalReferenceByGuid
                self.pos += 16
                attach(None, "<extguid>")
            else:
                raise ValueError(
                    f"Unknown Odin BinaryEntryType 0x{b:02x} at pos {self.pos - 1}/{self.length}"
                )
        return root


def decode_file(src: Path, dst: Path | None = None, max_items: int | None = None) -> Any:
    d = json.loads(src.read_text(encoding="utf-8"))
    sb = bytes(d.get("serializationData", {}).get("SerializedBytes", []))
    reader = OdinBinaryReader(sb)
    parsed = reader.parse_value(max_items=max_items)
    if dst is not None:
        dst.parent.mkdir(parents=True, exist_ok=True)
        dst.write_text(json.dumps(parsed, ensure_ascii=False, indent=2), encoding="utf-8")
    return parsed


if __name__ == "__main__":
    cfg = Path(r"D:\hero_assets\Config\json")
    out = Path(r"D:\hero_assets\web-game\public\data\decoded")
    targets = [
        ("CabNpcConfig.json", None),
        ("BountyHunter_NPC.json", None),
        ("CharacterTeamMemberExtendData.json", None),
        ("MapIDShift.json", None),
        ("ItemRarityData.json", None),
    ]
    for fn, limit in targets:
        p = cfg / fn
        if not p.exists():
            print(f"[SKIP] {fn}")
            continue
        try:
            res = decode_file(p, out / fn, max_items=limit)
            items = res.get("__items", []) if isinstance(res, dict) else res
            cnt = len(items) if isinstance(items, list) else 1
            print(f"[OK] {fn} -> {cnt} records")
            if isinstance(items, list) and items:
                print("   sample:", json.dumps(items[0], ensure_ascii=False)[:240])
        except Exception as ex:
            print(f"[ERR] {fn}: {ex}")
