"""Export the Beat This! small0 model to ONNX and check it against PyTorch."""
import sys

import numpy as np
import onnxruntime as ort
import torch

sys.path.insert(0, "repo")
from beat_this.inference import load_model  # noqa: E402

CHUNK = 1500
OUT = "beat_this_small0.onnx"

model = load_model("beat_this-small0.ckpt", device="cpu")
model.eval()
params = sum(p.numel() for p in model.parameters())
print(f"parameters: {params:,}")

dummy = torch.randn(1, CHUNK, 128)


class Wrapper(torch.nn.Module):
    def __init__(self, inner):
        super().__init__()
        self.inner = inner

    def forward(self, spect):
        out = self.inner(spect)
        return out["beat"], out["downbeat"]


wrapped = Wrapper(model).eval()
with torch.inference_mode():
    torch.onnx.export(
        wrapped,
        (dummy,),
        OUT,
        input_names=["spect"],
        output_names=["beat", "downbeat"],
        dynamic_axes={"spect": {1: "frames"}, "beat": {1: "frames"}, "downbeat": {1: "frames"}},
        opset_version=17,
        dynamo=False,
    )
print("exported", OUT)

session = ort.InferenceSession(OUT, providers=["CPUExecutionProvider"])
for frames in (CHUNK, 900, 212):
    x = torch.randn(1, frames, 128).abs() * 3
    with torch.inference_mode():
        ref_beat, ref_down = wrapped(x)
    beat, down = session.run(None, {"spect": x.numpy()})
    err_b = np.abs(beat - ref_beat.numpy()).max()
    err_d = np.abs(down - ref_down.numpy()).max()
    print(f"frames={frames} shape={beat.shape} max|diff| beat={err_b:.2e} downbeat={err_d:.2e}")
