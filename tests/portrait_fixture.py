"""Deterministic tall PNG for testing the portrait crop and PNG export."""
import struct
import zlib


def image():
    def chunk(tag, data):
        return (struct.pack(">I", len(data)) + tag + data +
                struct.pack(">I", zlib.crc32(tag + data)))

    w, h = 96, 240
    rows = bytearray()
    for y in range(h):
        rows.append(0)
        for x in range(w):
            rows.extend((2*x, y, (x + y) % 256))
    return (b"\x89PNG\r\n\x1a\n" +
            chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) +
            chunk(b"IDAT", zlib.compress(bytes(rows))) + chunk(b"IEND", b""))
