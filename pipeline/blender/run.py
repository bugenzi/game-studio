"""Runs one art file: blender --background --python run.py -- <game folder> <art file>"""
import runpy
import sys
import traceback
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import psx  # noqa: E402

try:
    psx.reset()
    runpy.run_path(sys.argv[sys.argv.index("--") + 2], init_globals={"psx": psx})
except Exception:
    # Blender exits with 0 after a Python error, so a failure has to be said out loud.
    traceback.print_exc()
    sys.stdout.flush()
    sys.exit(1)
