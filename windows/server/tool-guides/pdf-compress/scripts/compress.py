"""Compress ordinary 8-bit PDF photos while preserving the document and text."""
import argparse
import io
import shutil
import tempfile
from pathlib import Path

from pypdf.generic._image_xobject import _xobj_to_image
from PIL import Image
from pypdf import PdfReader, PdfWriter
from pypdf.generic import NameObject, NumberObject, EncodedStreamObject

p = argparse.ArgumentParser(description=__doc__)
p.add_argument("input", type=Path)
p.add_argument("output", type=Path)
p.add_argument("--quality", type=int, default=48, choices=range(1, 101), metavar="1..100")
p.add_argument("--max-side", type=int, default=1150)
a = p.parse_args()
if a.max_side < 1 or a.output.exists() or a.input.resolve() == a.output.resolve():
    p.error("Use a positive max-side and a new output path.")
r = PdfReader(a.input)
if r.is_encrypted:
    p.error("Encrypted PDF: supply an authorized decrypted copy.")
w = PdfWriter(clone_from=r)
seen = set()
changed = 0


def visit(resources):
    global changed
    for ref in resources.get("/XObject", {}).get_object().values() if "/XObject" in resources else ():
        obj = ref.get_object()
        if ref.idnum in seen:
            continue
        seen.add(ref.idnum)
        if obj.get("/Subtype") == "/Form":
            visit(obj.get("/Resources", {}))
            continue
        if (obj.get("/Subtype") != "/Image" or obj.get("/BitsPerComponent") != 8
                or obj.get("/ColorSpace") not in ("/DeviceRGB", "/DeviceGray")
                or any(k in obj for k in ("/Decode", "/Mask", "/ImageMask", "/SMaskInData", "/Alternates", "/F", "/Intent"))):
            continue
        if "/SMask" in obj:
            continue  # Preserve transparent artwork and its original mask together.
        _, _, img = _xobj_to_image(obj)
        if img is None or img.mode not in ("RGB", "L"):
            continue
        img.thumbnail((a.max_side, a.max_side), Image.Resampling.LANCZOS)
        data = io.BytesIO()
        img.save(data, "JPEG", quality=a.quality, optimize=True, subsampling=2)
        if data.tell() >= len(obj._data):
            continue
        new = EncodedStreamObject()
        new.update(obj)
        new.pop("/DecodeParms", None)
        new[NameObject("/Filter")] = NameObject("/DCTDecode")
        for key, val in zip(("/Width", "/Height"), img.size):
            new[NameObject(key)] = NumberObject(val)
        new._data = data.getvalue()
        w._replace_object(ref.idnum, new)
        changed += 1


for page in w.pages:
    visit(page.get("/Resources", {}))
    page.compress_content_streams()
w.compress_identical_objects(remove_duplicates=True, remove_unreferenced=True)
with tempfile.TemporaryDirectory(dir=a.output.parent) as tmp:
    candidate = Path(tmp) / "candidate.pdf"
    w.write(candidate)
    checked = PdfReader(candidate)
    if len(r.pages) != len(checked.pages) or any(
        x.extract_text() != y.extract_text() or x.mediabox != y.mediabox
        for x, y in zip(r.pages, checked.pages)
    ):
        raise SystemExit("Page count, text or dimensions changed; output discarded.")
    best = min((a.input, candidate), key=lambda f: f.stat().st_size)
    with best.open("rb") as src, a.output.open("xb") as dst:
        shutil.copyfileobj(src, dst)
    print(f"{len(r.pages)} pages; {changed} images recompressed; {a.input.stat().st_size} -> {a.output.stat().st_size} bytes")
