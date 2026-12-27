"""Runs one art file: blender --background --python run.py -- <game folder> <art file>"""
import importlib.util
import json
import runpy
import sys
import traceback
from pathlib import Path

HERE = Path(__file__).parent
GAME, ART = (Path(a) for a in sys.argv[sys.argv.index("--") + 1:][:2])


def kit(limits):
    """The kit in kit.py, held to the limits in this file, if there is one."""
    spec = importlib.util.spec_from_file_location("kit", HERE / "kit.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    if limits.exists():
        module.LIMITS.update(json.loads(limits.read_text()))
    return module


try:
    tools = {
        "kit": kit(GAME / "art" / "limits.json"),
        "psx": kit(HERE.parents[1] / "parts" / "ps1" / "art" / "limits.json"),  # the name in art made before there was a choice
    }
    tools["kit"].reset()
    runpy.run_path(str(ART), init_globals=tools)
except Exception:
    # Blender exits with 0 after a Python error, so a failure has to be said out loud.
    traceback.print_exc()
    sys.stdout.flush()
    sys.exit(1)
