"""Makes sound effects from descriptions with MOSS-SoundEffect. Runs in tools/audio/effects.

python -I effects.py <tools/audio> <jobs.json>, where jobs is [{"text", "seconds", "seed", "out"}, ...].
Prints one line "STUDIO {json}" for each finished sound.
"""
import json
import sys
import time

import mlx.core as mx
import tokenizers
from mlx_speech.audio import write_wav
from mlx_speech.models.moss_local import tokenizer as moss_tokenizer


class Tokenizer:
    """tokenizers 1.0 split its class in two: from_file() gives an editable spec, and only compile() gives
    something that encodes. mlx-speech 0.6 still expects both in one, so hand it the compiled half."""

    @staticmethod
    def from_file(path):
        spec = tokenizers.Tokenizer.from_file(path)
        return spec.compile() if hasattr(spec, "compile") else spec


moss_tokenizer.Tokenizer = Tokenizer


def main(tools, jobs_file):
    from mlx_speech import tts

    with open(jobs_file, encoding="utf-8") as f:
        jobs = json.load(f)
    started = time.time()
    model = tts.load(f"{tools}/models/moss-sound-effect/mlx-4bit", codec_path_or_repo=f"{tools}/models/moss-codec/mlx-int8")
    print(f"loaded in {time.time() - started:.0f} s", flush=True)
    for job in jobs:
        started = time.time()
        mx.random.seed(job["seed"])
        # The length is only a hint to the model, so stop it well before it runs away.
        limit = int(job["seconds"] * 12.5 * 2) + 60
        result = model.generate(job["text"], duration_seconds=job["seconds"], max_new_tokens=limit)
        write_wav(job["out"], result.waveform, sample_rate=result.sample_rate)
        length = result.waveform.shape[-1] / result.sample_rate
        print("STUDIO " + json.dumps({"out": job["out"], "length": round(length, 2), "took": round(time.time() - started, 1)}), flush=True)
        mx.clear_cache()


if __name__ == "__main__":
    main(*sys.argv[1:])
