#!/usr/bin/env python3
"""Build a GNOME Extensions submission from the reviewed Dalga sources."""

import argparse
import json
from pathlib import Path
import re
from urllib.parse import urlparse
from zipfile import ZIP_DEFLATED, ZipFile

root = Path(__file__).resolve().parent / "dalga"
files = (
    "extension.js", "wallpaper.js", "audio.js", "tracks.js", "wave.glsl", "COPYING",
    "schemas/org.gnome.shell.extensions.dalga.gschema.xml",
    "icons/dalga-wave-symbolic.svg", "icons/dalga-lightning-symbolic.svg", "icons/dalga-panel.png",
)
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("uuid", help="Permanent extension identifier, e.g. dalga@your-name.github.io")
parser.add_argument("url", help="Public source and issue tracker URL")
parser.add_argument("--output", type=Path, required=True, help="Destination ZIP file")
args = parser.parse_args()
if not re.fullmatch(r"[A-Za-z0-9_.-]+@[A-Za-z0-9_.-]+", args.uuid):
    parser.error("UUID must be extension-id@namespace.")
namespace = args.uuid.split("@")[1].lower()
if namespace == "gnome.org" or namespace.endswith(".gnome.org"):
    parser.error("Choose your own namespace.")
url = urlparse(args.url)
if url.scheme != "https" or not url.hostname or url.username or url.password:
    parser.error("Enter the HTTPS address of the public source repository.")

metadata = json.loads((root / "metadata.json").read_text(encoding="utf-8"))
metadata["uuid"] = args.uuid
metadata["url"] = args.url
with ZipFile(args.output, mode="x", compression=ZIP_DEFLATED) as archive:
    archive.writestr("metadata.json", json.dumps(metadata, ensure_ascii=False, indent=2) + "\n")
    for name in files:
        archive.write(root / name, name)
print(args.output)
