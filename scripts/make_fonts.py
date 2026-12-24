"""Convert WOFF 1 font files to TrueType (TTF) for jsPDF.

Standard library only. Unpacks the WOFF table directory, zlib-decompresses
each table, and writes a sfnt (TTF) file with a correct table directory.

Usage: python scripts/make_fonts.py
"""

import struct
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FONTSOURCE = ROOT / "node_modules" / "@fontsource"

# (source WOFF, output TTF)
JOBS = [
    (FONTSOURCE / "fredoka" / "files" / "fredoka-latin-500-normal.woff", ROOT / "public" / "fonts" / "Fredoka-Medium.ttf"),
    (FONTSOURCE / "poppins" / "files" / "poppins-latin-400-normal.woff", ROOT / "public" / "fonts" / "Poppins-Regular.ttf"),
    (FONTSOURCE / "poppins" / "files" / "poppins-latin-600-normal.woff", ROOT / "public" / "fonts" / "Poppins-SemiBold.ttf"),
]

HEAD_ADJUSTMENT_MAGIC = 0xB1B0AFBA
WOFF_HEADER_SIZE = 44
WOFF_ENTRY_SIZE = 20


def checksum(data: bytes) -> int:
    padded = data + b"\0" * (-len(data) % 4)
    return sum(struct.unpack(">%dI" % (len(padded) // 4), padded)) & 0xFFFFFFFF


def woff_to_ttf(woff: bytes) -> bytes:
    if woff[:4] != b"wOFF":
        raise ValueError("not a WOFF file")
    flavor = woff[4:8]
    num_tables = struct.unpack(">H", woff[12:14])[0]

    tables = []
    for i in range(num_tables):
        at = WOFF_HEADER_SIZE + i * WOFF_ENTRY_SIZE
        tag, offset, comp_len, orig_len, _orig_sum = struct.unpack(">4sIIII", woff[at:at + WOFF_ENTRY_SIZE])
        raw = woff[offset:offset + comp_len]
        data = zlib.decompress(raw) if comp_len < orig_len else raw
        if len(data) != orig_len:
            raise ValueError("table %r has the wrong length after decompression" % tag)
        if tag == b"head":
            # checkSumAdjustment is recomputed below, so start from zero.
            data = data[:8] + b"\0\0\0\0" + data[12:]
        tables.append((tag, data))
    tables.sort(key=lambda t: t[0])

    n = len(tables)
    entry_selector = n.bit_length() - 1
    search_range = (1 << entry_selector) * 16
    range_shift = n * 16 - search_range

    header = struct.pack(">4sHHHH", flavor, n, search_range, entry_selector, range_shift)
    offset = 12 + 16 * n
    records = b""
    body = b""
    head_offset = None
    for tag, data in tables:
        if tag == b"head":
            head_offset = offset
        records += struct.pack(">4sIII", tag, checksum(data), offset, len(data))
        padded = data + b"\0" * (-len(data) % 4)
        body += padded
        offset += len(padded)

    font = bytearray(header + records + body)
    adjustment = (HEAD_ADJUSTMENT_MAGIC - checksum(bytes(font))) & 0xFFFFFFFF
    font[head_offset + 8:head_offset + 12] = struct.pack(">I", adjustment)
    return bytes(font)


def main() -> None:
    for source, target in JOBS:
        ttf = woff_to_ttf(source.read_bytes())
        if ttf[:4] != b"\x00\x01\x00\x00":
            raise ValueError("%s does not produce a TrueType (00 01 00 00) font" % source.name)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(ttf)
        print("wrote %s (%d bytes)" % (target.relative_to(ROOT), len(ttf)))


if __name__ == "__main__":
    main()
