"""Checks the listing text in listing.md against the portal's limits."""
import re
from pathlib import Path

text = Path(__file__).with_name("listing.md").read_text(encoding="utf-8")


def section(title: str) -> str:
    m = re.search(rf"^## {re.escape(title)}\n\n(.*?)(?=\n## |\Z)", text, flags=re.S | re.M)
    return m.group(1).strip() if m else ""


for title, limit in [("Server name", 100), ("One-liner", 200), ("Description", 2000)]:
    n = len(section(title))
    print(f"{title:12} {n:5} / {limit}  {'OK' if 0 < n <= limit else 'TOO LONG'}")
