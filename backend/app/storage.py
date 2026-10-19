"""Filesystem locations for user-uploaded media.

Uploads live outside the database in ``backend/uploads`` and are served by the
API under ``/media`` (see ``main.py``). Each hangout gets its own sub-folder.
"""

from pathlib import Path

MEDIA_ROOT = Path(__file__).resolve().parent.parent / "uploads"

MEDIA_ROOT.mkdir(parents=True, exist_ok=True)
