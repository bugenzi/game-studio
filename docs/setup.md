# Setting up a new Mac

You need a Mac with Apple silicon. 16 GB of memory is enough for the games, 32 GB is better for the sound models.
`bin/studio doctor` tells you at any time what is still missing.

## 1. The programs

| Program | Version | From |
|---------|---------|------|
| Node | 22 or newer | <https://nodejs.org> |
| Git | any | comes with Apple's command line tools: `xcode-select --install` |
| Docker Desktop | any | <https://www.docker.com/products/docker-desktop> |
| Blender | 5.3 | <https://www.blender.org/download> |
| Godot | 4.8, the standard version and not .NET | <https://godotengine.org/download/macos> |

Put Blender and Godot in `Applications`, your own or the Mac's. If they are somewhere else, set `BLENDER` and `GODOT` to the
program inside the app, for example `/path/Godot.app/Contents/MacOS/Godot`.

Godot also needs its export templates, or it can't build for the browser. Open Godot once, then Editor → Manage Export
Templates → Download and Install.

## 2. The board

```bash
bin/studio up
```

```bash
bin/studio doctor
```

The board is at <http://localhost:4330>. The first start builds it and takes about a minute.

## 3. The sound models

Only needed to make new sounds. The part `walking` brings its own, so you can do this later. They take about 17 GB on disk and
need no account. Both run on the Mac, without the internet once they are there.

You need [uv](https://docs.astral.sh/uv/) for Python. Run these from the studio's folder.

Sound effects: MOSS-SoundEffect (Apache 2.0), converted for Apple silicon, 6 GB.

```bash
uv venv --python 3.13 tools/audio/effects
```

```bash
uv pip install --python tools/audio/effects/bin/python mlx-speech==0.6.0 mlx==0.33.0 huggingface_hub==1.33.0
```

```bash
tools/audio/effects/bin/hf download appautomaton/openmoss-sound-effect-mlx --revision 5dcecb4d2cc8f48ba45eab61a61bbc5865a5585a --local-dir tools/audio/models/moss-sound-effect
```

```bash
tools/audio/effects/bin/hf download appautomaton/openmoss-audio-tokenizer-mlx --revision 3b22b5958c15f807e3ca8faae2cc3b7cc4b74552 --local-dir tools/audio/models/moss-codec
```

Music: ACE-Step 1.5 (MIT), 11 GB.

```bash
git clone https://github.com/ace-step/ACE-Step-1.5.git tools/audio/ace
```

```bash
git -C tools/audio/ace checkout 2e59c9d00d62c86ddb3d3b779203a20663f001f7
```

```bash
uv sync --project tools/audio/ace --frozen
```

```bash
tools/audio/ace/.venv/bin/acestep-download --dir tools/audio/ace/checkpoints
```

## 4. Try it

```bash
bin/studio new "First try"
```

```bash
bin/studio check first-try
```

```bash
bin/studio build first-try
```

Then play it at <http://localhost:4330/play/first-try/>. To remove it again, delete `games/first-try`.
