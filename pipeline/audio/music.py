"""Makes music from descriptions with ACE-Step 1.5. Runs in tools/audio/ace.

python -I music.py <tools/audio> <jobs.json>, where jobs is [{"text", "seconds", "seed", "bpm", "key", "out"}, ...].
Prints one line "STUDIO {json}" for each finished piece.
"""
import json
import shutil
import sys
import tempfile
import time


def main(tools, jobs_file):
    root = f"{tools}/ace"
    sys.path.insert(0, root)
    from acestep.handler import AceStepHandler
    from acestep.inference import GenerationConfig, GenerationParams, generate_music
    from acestep.llm_inference import LLMHandler

    with open(jobs_file, encoding="utf-8") as f:
        jobs = json.load(f)
    model = AceStepHandler()
    status, ok = model.initialize_service(project_root=root, config_path="acestep-v15-turbo", device="auto")
    if not ok:
        sys.exit(status)
    for job in jobs:
        started = time.time()
        params = GenerationParams(
            caption=job["text"], lyrics="[Instrumental]", instrumental=True, bpm=job.get("bpm"), keyscale=job.get("key", ""),
            duration=job["seconds"], seed=job["seed"], shift=3.0,
            thinking=False, use_cot_metas=False, use_cot_caption=False, use_cot_language=False,
        )
        with tempfile.TemporaryDirectory() as folder:
            config = GenerationConfig(batch_size=1, use_random_seed=False, seeds=[job["seed"]], audio_format="wav")
            result = generate_music(model, LLMHandler(), params, config, save_dir=folder)
            if not result.success:
                sys.exit(result.error)
            shutil.move(result.audios[0]["path"], job["out"])
        print("STUDIO " + json.dumps({"out": job["out"], "length": job["seconds"], "took": round(time.time() - started, 1)}), flush=True)


if __name__ == "__main__":
    main(*sys.argv[1:])
