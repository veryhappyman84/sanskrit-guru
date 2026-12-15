#!/usr/bin/env python3
"""Verify glyph coverage of the self-hosted fonts actually loaded by the app
(src/app/fonts.css):
  - Noto Sans Devanagari, devanagari subset  -> all Devanagari used by the dataset
  - Noto Sans, latin + latin-ext + cyrillic  -> IAST and Russian/English UI
Exit 1 if a required character is missing. Requires: pip install fonttools brotli"""
import glob, os, sys, unicodedata
from fontTools.ttLib import TTFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FS = os.path.join(ROOT, "node_modules/@fontsource")

def cmap_of(pattern):
    files = sorted(glob.glob(os.path.join(FS, pattern)))
    if not files:
        sys.exit(f"no font files for {pattern}")
    cm = set()
    for f in files:
        cm |= set(TTFont(f).getBestCmap().keys())
    return cm, len(files)

deva, n1 = cmap_of("noto-sans-devanagari/files/noto-sans-devanagari-devanagari-*-normal.woff2")
latin, n2 = cmap_of("noto-sans/files/noto-sans-[lc]*-[46]00-normal.woff2")

CHECKS = [
    ("Devanagari (Noto Sans Devanagari)", deva,
     "अआइईउऊऋॠऌॡएऐओऔकखगघङचछजझञटठडढणतथदधनपफबभमयरलवशषसहािीुूृॄॢॣेैोौंःँ्ऽॐ०१२३४५६७८९।॥‌‍", True),
    ("IAST (Noto Sans)", latin, "aāiīuūṛṝḷḹeoṃḥṅñṭḍṇśṣkgcjtdnpbmyrlvsh'|ïüAĀĪŪṚṜḶḸṂḤṄÑṬḌṆŚṢ", True),
    ("Cyrillic (Noto Sans)", latin, "АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯабвгдеёжзийклмнопрстуфхцчшщъыьэюя", True),
    ("IAST combining marks, input alternatives only", latin, "̥̐", False),
]
ok = True
for label, cm, chars, required in CHECKS:
    uniq = list(dict.fromkeys(chars))
    miss = [c for c in uniq if ord(c) not in cm]
    state = "OK" if not miss else ("MISSING" if required else "not covered (system fallback)")
    print(f"{label}: {len(uniq) - len(miss)}/{len(uniq)} {state}" +
          ("" if not miss else " -> " + ", ".join(f"U+{ord(c):04X} {unicodedata.name(c, '?')}" for c in miss)))
    ok = ok and (not miss or not required)
print(f"font files checked: {n1 + n2}")
sys.exit(0 if ok else 1)
