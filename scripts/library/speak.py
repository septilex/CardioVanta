"""Maya's voice and ears. Both run on this computer only: no sound is sent anywhere, and none that is heard is saved.

    .venv-ecg/Scripts/python -I scripts/library/speak.py --sample out.mp3 [voice]     # one sentence, to choose a voice
    .venv-ecg/Scripts/python -I scripts/library/speak.py --record                     # the lessons, into public/heart-assistant/voice
    .venv-ecg/Scripts/python -I scripts/library/speak.py --check                      # what the ears make of the recordings

Voice: Kokoro-82M v1.0 (Apache-2.0), onnx-community/Kokoro-82M-v1.0-ONNX revision 1939ad2a, half-precision model.
Ears: Whisper base.en (MIT), Systran/faster-whisper-base.en revision 3d3d5dee. Both are in data/library/voice.
Needs faster-whisper==1.2.1 and kokoro-onnx==0.7.0 beside what search.py needs.
"""
import hashlib
import io
import json
import re
import sys
import threading
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
MODELS = ROOT / "data" / "library" / "voice"
LESSONS, LINES, TALK, RECORDED = ROOT / "src/content/lessons.json", ROOT / "src/content/assistant-lines.json", ROOT / "src/content/talk.json", ROOT / "public/heart-assistant/voice"
SAID_SO = MODELS / "recorded.json"  # how each recording was said
VOICES = ("af_heart", "am_michael", "am_fenrir", "am_puck")
CHOSEN = "af_heart"
# How she says it: pace, the breath after a sentence, and the longer one before a last line (in seconds). Paces closer than 0.04 sound the same;
# the page slows "calm" down further (voice.ts).
TONES = {"calm": (0.92, 0.6, 0.6), "fun": (1.04, 0.45, 0.65), "plain": (0.96, 0.42, 0.42)}
RATE, HEARD_RATE, BITS = 24000, 16000, 40000
LONGEST_HEARD = 20  # seconds
# What the ears should expect to hear: names Whisper would otherwise take for everyday words.
HINT = "Questions about the heart: aorta, atrium, ventricle, mitral valve, angina, arrhythmia, atrial fibrillation, plaque, stent, ECG, echo, cholesterol, statins, pericarditis, cardiomyopathy."
# Letters he should say one by one, and signs he should say as words.
SAID = [(r"\b(ECG|EKG|CPR|AED|LDL|HDL|MRI|CT|TEE|PCI|CABG|ICD|TIA|DVT|BNP|NIH|LAD|PAD|AV|SA|TMT|BP)(s?)\b", lambda m: " ".join(m[1]) + ("s" if m[2] else "")), (r"(\d+)/(\d+)", r"\1 over \2"), (r"(\d)\s*%", r"\1 percent"), (r"(\d)\s*[–-]\s*(\d)", r"\1 to \2"), (r"mm ?Hg", "millimetres of mercury")]

# Words eSpeak says wrongly, first by spelling (it takes the wrong one of two words), then by sound.
MEANT = [(r"\b(valves?|flaps|them|don't|then) close\b", r"\1 cloze"), (r"\bclose (?=to stop\b)", "cloze "), (r"\blive (?=longer\b)", "liv ")]
SOUNDS = {"pɹˈædʒɪt": "pɹˈʌdʒɪt", "sɪnˈoʊtɹɪəl": "sˌaɪnoʊˈeɪtɹiəl", "ˈæŋɡɪˌɑːɡɹæm": "ˈændʒiəˌɡɹæm", "ˈæŋɡɪˌɑːplɐsti": "ˈændʒiəˌplæsti", "tɹˈaɪkəspˌɪd": "tɹaɪkˈʌspɪd", "tɹˈɑːpənˌɪn": "tɹˈoʊpənɪn"}


def aloud(text):
    for pattern, said in SAID:
        text = re.sub(pattern, said, text)
    return text


def sounds(phonemes):
    for wrong, right in SOUNDS.items():
        phonemes = phonemes.replace(wrong, right)
    return phonemes


def name_of(text):
    """The file a recorded text is kept under: a changed text gets a new recording."""
    return hashlib.sha256(text.encode()).hexdigest()[:16]


def mp3(sound):
    import av
    out = io.BytesIO()
    with av.open(out, "w", format="mp3") as file:
        stream = file.add_stream("libmp3lame", rate=RATE, layout="mono")
        stream.bit_rate = BITS
        whole = (np.clip(sound, -1, 1) * 32767).astype(np.int16)
        for at in range(0, len(whole), 576):  # what one frame of an MP3 holds at this rate
            frame = av.AudioFrame.from_ndarray(whole[None, at:at + 576].copy(), format="s16p", layout="mono")
            frame.sample_rate, frame.pts = RATE, at
            file.mux(stream.encode(frame))
        file.mux(stream.encode(None))
    return out.getvalue()


def full_precision(half, full):
    """The same weights in 32-bit numbers: in 16 bits two of the three voices overflow on the processor, and say nothing."""
    import onnx
    from onnx import TensorProto, numpy_helper
    model = onnx.load(str(half))

    def wider(tensor):
        if tensor.data_type == TensorProto.FLOAT16:
            tensor.CopyFrom(numpy_helper.from_array(numpy_helper.to_array(tensor).astype(np.float32), tensor.name))

    def change(graph):
        for tensor in graph.initializer:
            wider(tensor)
        for info in [*graph.input, *graph.output, *graph.value_info]:
            if info.type.tensor_type.elem_type == TensorProto.FLOAT16:
                info.type.tensor_type.elem_type = TensorProto.FLOAT
        for node in graph.node:
            for a in node.attribute:
                if a.name in ("to", "dtype") and a.i == TensorProto.FLOAT16:
                    a.i = TensorProto.FLOAT
                if a.type == onnx.AttributeProto.TENSOR:
                    wider(a.t)
                if a.type == onnx.AttributeProto.GRAPH:
                    change(a.g)
    change(model.graph)
    onnx.save(model, str(full))


class Voice:
    def __init__(self, threads=4):
        import onnxruntime
        from kokoro_onnx import Kokoro
        voices = MODELS / "kokoro" / "voices.npz"
        if not voices.exists() or set(np.load(voices).files) != set(VOICES):
            np.savez(voices, **{v: np.fromfile(MODELS / "kokoro" / f"{v}.bin", np.float32).reshape(-1, 1, 256) for v in VOICES})
        model = MODELS / "kokoro" / "model-32.onnx"
        if not model.exists():
            full_precision(MODELS / "kokoro" / "model.onnx", model)
        options = onnxruntime.SessionOptions()
        options.intra_op_num_threads = threads
        options.enable_cpu_mem_arena = False  # as in search.py: this laptop has little to spare
        self.kokoro = Kokoro.from_session(onnxruntime.InferenceSession(str(model), options, providers=["CPUExecutionProvider"]), str(voices))

        plain = self.kokoro.tokenizer.phonemize
        self.kokoro.tokenizer.phonemize = lambda *a, **k: sounds(plain(*a, **k))

    def perform(self, text, tone="plain", voice=CHOSEN):
        """A whole reply, one sentence at a time, with a breath between them."""
        _, breath, last = TONES[tone]
        parts = [p for p in re.split(r"(?<=[a-z0-9)][.!?])\s+(?=[A-Z\"'])", text) if p]
        sound = []
        for i, part in enumerate(parts):
            if i:
                rest = (last if i == len(parts) - 1 else breath) + (0.12 if parts[i - 1].endswith("?") else 0)
                sound.append(np.zeros(int(RATE * rest), np.float32))
            sound.append(self.say(part, voice, tone))
        return np.concatenate(sound)

    def say(self, text, voice=CHOSEN, tone="plain"):
        for pattern, meant in MEANT:
            text = re.sub(pattern, meant, text)
        return self.kokoro.create(aloud(text), voice=voice, speed=TONES[tone][0], lang="en-us")[0]


def samples(recording):
    """A recording made by a browser as 16,000 samples a second, at most LONGEST_HEARD seconds of it."""
    import av
    parts, size = [], 0
    with av.open(io.BytesIO(recording)) as file:
        turn = av.AudioResampler("flt", "mono", HEARD_RATE)
        for frame in file.decode(audio=0):
            for part in turn.resample(frame):
                parts.append(part.to_ndarray().ravel())
                size += len(parts[-1])
            if size > LONGEST_HEARD * HEARD_RATE:
                break
    return np.concatenate(parts)[:LONGEST_HEARD * HEARD_RATE] if parts else np.zeros(0, np.float32)


class Ears:
    """Loaded for a question and let go when nobody has spoken for a while: they hold a gigabyte."""
    KEPT = 120  # seconds

    def __init__(self, threads=4):
        self.threads, self.model, self.rest = threads, None, None

    def wake(self):
        # Its model reader loads PyTorch when it finds it, a gigabyte that hearing never uses.
        loaded = sys.modules.get("torch")
        sys.modules["torch"] = loaded
        try:
            from faster_whisper import WhisperModel
        finally:
            if loaded is None:
                del sys.modules["torch"]
        self.model = WhisperModel(str(MODELS / "whisper"), device="cpu", compute_type="int8", cpu_threads=self.threads, local_files_only=True)

    def sleep(self):
        self.model = None

    def hear(self, recording):
        """The words in a recording. Empty when nobody speaks."""
        sound = samples(recording)
        if len(sound) < HEARD_RATE // 4:
            return ""
        if self.rest:
            self.rest.cancel()
        if self.model is None:
            self.wake()
        model = self.model
        self.rest = threading.Timer(self.KEPT, self.sleep)
        self.rest.daemon = True
        self.rest.start()
        parts, _ = model.transcribe(sound, language="en", beam_size=5, initial_prompt=HINT, vad_filter=True, condition_on_previous_text=False)
        return " ".join(p.text.strip() for p in parts if p.no_speech_prob < 0.6).strip()


def texts():
    steps = [s["text"] for lesson in json.loads(LESSONS.read_text(encoding="utf-8"))["lessons"] for s in lesson["steps"]]
    talk = [line for topic in json.loads(TALK.read_text(encoding="utf-8"))["talk"] for line in topic["say"]]
    return {name_of(t): t for t in steps + talk + list(json.loads(LINES.read_text(encoding="utf-8")).values())}


def tones():
    """The tone of each recording: jokes for everyday talk, gentle for the hard moments, plain for lessons."""
    talk = {name_of(line): "calm" if topic.get("kind") else "fun" for topic in json.loads(TALK.read_text(encoding="utf-8"))["talk"] for line in topic["say"]}
    lines = json.loads(LINES.read_text(encoding="utf-8"))
    return {**talk, **{name_of(lines[k]): "calm" for k in ("crisis", "emergency") if k in lines}}


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    if "--sample" in sys.argv:
        out, *voice = sys.argv[sys.argv.index("--sample") + 1:]
        Path(out).write_bytes(mp3(Voice().say("Hi! I'm Maya. A heart attack starts in an artery. Plaque can break open, and a blood clot blocks the way, so the muscle loses its oxygen.", *(voice or [CHOSEN]))))
    elif "--record" in sys.argv:
        RECORDED.mkdir(parents=True, exist_ok=True)
        wanted = texts()
        voice, tone = Voice(threads=8), tones()
        # Said another way (TONES), a text is recorded again although its words are the same.
        way = {name: json.dumps([tone.get(name, "plain"), TONES[tone.get(name, "plain")], CHOSEN]) for name in wanted}
        done = json.loads(SAID_SO.read_text(encoding="utf-8")) if SAID_SO.exists() else {}
        for n, (name, text) in enumerate(wanted.items()):
            if done.get(name) != way[name] or not (RECORDED / f"{name}.mp3").exists():
                (RECORDED / f"{name}.mp3").write_bytes(mp3(voice.perform(text, tone.get(name, "plain"))))
                done[name] = way[name]
                SAID_SO.write_text(json.dumps(done), encoding="utf-8")
        for old in RECORDED.glob("*.mp3"):
            if old.stem not in wanted:
                old.unlink()
        print(len(wanted), "texts recorded,", round(sum(f.stat().st_size for f in RECORDED.glob("*.mp3")) / 1e6, 1), "MB")
    elif "--check" in sys.argv:
        # A word he says badly comes back as another word. Numbers and joined words are written in more than one way.
        ears, plain, right, total = Ears(threads=8), lambda t: re.findall(r"[a-z]+", aloud(t).lower().replace("'", "")), 0, 0
        for name, text in texts().items():
            file = RECORDED / f"{name}.mp3"
            if not file.exists():
                continue
            said, heard = plain(text), plain(ears.hear(file.read_bytes()))
            missing = [w for w in said if len(w) > 3 and w not in heard and w not in "".join(heard)]
            right, total = right + len([w for w in said if len(w) > 3]) - len(missing), total + len([w for w in said if len(w) > 3])
            if missing:
                print(name, "| written:", " ".join(missing), "| heard:", " ".join(w for w in heard if len(w) > 3 and w not in said))
        print(f"{right} of {total} longer words came back as written")
    else:
        print(__doc__)
