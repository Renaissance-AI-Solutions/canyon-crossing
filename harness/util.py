"""Small file helpers shared by the transports and the runner."""

import hashlib
import os
from pathlib import Path


def sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def save(path, text):
    """Write through a temporary file so a stopped run never leaves half a record."""
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name(f"{path.name}.{os.getpid()}.tmp")
    temp.write_text(text, encoding="utf8")
    temp.replace(path)


def require(test, reason):
    if not test:
        raise ValueError(reason)
