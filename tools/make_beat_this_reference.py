"""Reference outputs from the official Beat This! code, for checking the JS port."""
import json
import sys

import numpy as np
import torch

sys.path.insert(0, "repo")
from beat_this.inference import load_model, split_piece, split_predict_aggregate  # noqa: E402
from beat_this.model.postprocessor import Postprocessor  # noqa: E402
from beat_this.preprocessing import LogMelSpect  # noqa: E402

SR = 22050


def reference_signal(seconds=12.0):
    """Must match referenceSignal() in test/fixtures/beatThisReference.js exactly."""
    t = np.arange(int(seconds * SR)) / SR
    x = 0.2 * np.sin(2 * np.pi * 220 * t)
    rel = t - 0.25
    idx = np.floor(rel / 0.5)
    d = rel - idx * 0.5
    hit = (rel >= 0) & (d < 0.1)
    accent = np.where(np.mod(idx, 4) == 0, 0.9, 0.5)
    kick = np.exp(-d * 40) * np.sin(2 * np.pi * (60 + 100 * np.exp(-d * 30)) * d) * accent
    return (x + np.where(hit, kick, 0.0)).astype(np.float32)


signal = reference_signal()
spect = LogMelSpect()(torch.tensor(signal))
model = load_model("beat_this-small0.ckpt", device="cpu")
with torch.inference_mode():
    pred = split_predict_aggregate(spect, chunk_size=1500, border_size=6, overlap_mode="keep_first", model=model)
beats, downbeats = Postprocessor(type="minimal")(pred["beat"], pred["downbeat"])

frames_to_keep = [0, 1, 2, 25, 100, 300, spect.shape[0] - 1]
starts = {n: split_piece(torch.zeros(n, 128), 1500, border_size=6)[1].tolist() for n in (212, 1488, 1500, 3200, 5000)}

reference = {
    "sampleRate": SR,
    "frames": int(spect.shape[0]),
    "frameSums": spect.sum(dim=1).tolist(),
    "sampleFrames": {str(i): spect[i].tolist() for i in frames_to_keep},
    "beatLogits": pred["beat"].tolist(),
    "downbeatLogits": pred["downbeat"].tolist(),
    "beats": [float(b) for b in beats],
    "downbeats": [float(d) for d in downbeats],
    "chunkStarts": starts,
}
with open("beat_this_reference.json", "w") as f:
    json.dump(reference, f)
print("frames", spect.shape, "beats", len(beats), "downbeats", len(downbeats))
print("first beats", [round(float(b), 3) for b in beats[:6]], "downbeats", [round(float(d), 3) for d in downbeats[:4]])
print("starts", starts)
