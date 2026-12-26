"""A rough machine ear: ACE-Step's language model writes down what it hears. Runs in tools/audio/ace.

python -I listen.py <tools/audio> <jobs.json>, where jobs is a list of WAV paths. It was trained on music, so its words
about an effect are only a hint. Prints one line "STUDIO {json}" for each file.
"""
import json
import sys


def main(tools, jobs_file):
    root = f"{tools}/ace"
    sys.path.insert(0, root)
    from acestep.handler import AceStepHandler
    from acestep.inference import understand_music
    from acestep.llm_inference import LLMHandler

    with open(jobs_file, encoding="utf-8") as f:
        files = json.load(f)
    model, words = AceStepHandler(), LLMHandler()
    status, ok = model.initialize_service(project_root=root, config_path="acestep-v15-turbo", device="auto")
    if ok:
        status, ok = words.initialize(checkpoint_dir=f"{root}/checkpoints", lm_model_path="acestep-5Hz-lm-1.7B", backend="mlx")
    if not ok:
        sys.exit(status)
    for file in files:
        heard = understand_music(words, model.convert_src_audio_to_codes(file), temperature=0.3)
        found = {"file": file, "heard": heard.caption, "bpm": heard.bpm, "key": heard.keyscale, "words": heard.lyrics[:120]} if heard.success else {"file": file, "heard": "", "error": heard.error}
        print("STUDIO " + json.dumps(found, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main(*sys.argv[1:])
