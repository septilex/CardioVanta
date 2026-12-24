"""
Train the ECG infarct model on folds 1-8 and choose on fold 9. Never reads fold 10. See PROTOCOL.md.

    .venv-ecg/Scripts/python scripts/research/ecg/train.py --width 32 --seed 0
"""
from __future__ import annotations

import argparse
import json
import time
from pathlib import Path

import numpy as np
import torch
from sklearn.metrics import roc_auc_score
from torch import nn

DATA = Path(__file__).resolve().parents[3] / "data" / "ptbxl"
OUTPUTS = ["any", "inferior", "front_septal", "lateral"]


class Block(nn.Module):
    def __init__(self, a: int, b: int, stride: int, drop: float):
        super().__init__()
        self.path = nn.Sequential(
            nn.Conv1d(a, b, 9, stride, 4, bias=False), nn.BatchNorm1d(b), nn.ReLU(), nn.Dropout(drop),
            nn.Conv1d(b, b, 9, 1, 4, bias=False), nn.BatchNorm1d(b))
        self.skip = nn.Identity() if a == b and stride == 1 else nn.Sequential(nn.Conv1d(a, b, 1, stride, bias=False), nn.BatchNorm1d(b))

    def forward(self, x):
        return torch.relu(self.path(x) + self.skip(x))


class EcgNet(nn.Module):
    """1D residual network. Input: 12 leads x samples at 100 Hz, in millivolts. Output: four logits."""

    def __init__(self, width: int = 32, drop: float = 0.2):
        super().__init__()
        w = [width, width * 2, width * 3, width * 4]
        self.stem = nn.Sequential(nn.Conv1d(12, width, 15, 1, 7, bias=False), nn.BatchNorm1d(width), nn.ReLU())
        self.blocks = nn.Sequential(*[Block(a, b, 2, drop) for a, b in zip([width] + w[:-1], w)], Block(w[-1], w[-1], 2, drop))
        self.head = nn.Sequential(nn.Dropout(0.3), nn.Linear(w[-1] * 2, len(OUTPUTS)))

    def forward(self, x):
        x = (x - x.mean(-1, keepdim=True)).clamp(-5, 5)  # drop each lead's constant offset; limit artefacts
        x = self.blocks(self.stem(x))
        return self.head(torch.cat([x.mean(-1), x.amax(-1)], 1))


def load(folds) -> tuple[torch.Tensor, torch.Tensor, np.ndarray]:
    lab = np.load(DATA / "labels.npz")
    rows = np.flatnonzero(np.isin(lab["fold"], list(folds)))
    x = np.load(DATA / "signals.npy", mmap_mode="r")[rows]
    return torch.from_numpy(np.ascontiguousarray(x)), torch.from_numpy(lab["main"][rows]).float(), lab["mention"][rows]


@torch.no_grad()
def predict(model: nn.Module, x: torch.Tensor, device: str) -> np.ndarray:
    model.eval()
    return torch.cat([torch.sigmoid(model(x[i:i + 512].to(device).float() / 1000)).cpu() for i in range(0, len(x), 512)]).numpy()


def aucs(y: np.ndarray, p: np.ndarray) -> dict[str, float]:
    out = {}
    for j, name in enumerate(OUTPUTS):
        known = ~np.isnan(y[:, j])
        out[name] = round(float(roc_auc_score(y[known, j], p[known, j])), 4)
    return out


def augment(x: torch.Tensor) -> torch.Tensor:
    """A random 8-10 s stretch, a small gain change, slow baseline wander and a little noise."""
    n, _, t = x.shape
    x = x * (1 + 0.1 * torch.randn(n, 1, 1, device=x.device))
    phase = torch.rand(n, 1, 1, device=x.device) * 6.283 + torch.linspace(0, 6.283, t, device=x.device) * (1 + 3 * torch.rand(n, 1, 1, device=x.device))
    x = x + 0.05 * torch.randn(n, x.shape[1], 1, device=x.device) * torch.sin(phase) + 0.01 * torch.randn_like(x)
    length = int(torch.randint(800, t + 1, (1,)))
    start = int(torch.randint(0, t - length + 1, (1,)))
    return x[..., start : start + length]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--width", type=int, default=32)
    ap.add_argument("--seed", type=int, default=0)
    ap.add_argument("--epochs", type=int, default=30)
    a = ap.parse_args()
    torch.manual_seed(a.seed)
    device = "cuda" if torch.cuda.is_available() else "cpu"
    x, y, _ = load(range(1, 9))
    xv, yv, _ = load([9])
    model = EcgNet(a.width).to(device)
    opt = torch.optim.AdamW(model.parameters(), lr=1e-3, weight_decay=0.02)
    steps = len(x) // 128
    plan = torch.optim.lr_scheduler.OneCycleLR(opt, 3e-3, total_steps=a.epochs * steps)
    scaler = torch.amp.GradScaler(enabled=device == "cuda")
    out = DATA / "runs" / f"w{a.width}-s{a.seed}"
    out.mkdir(parents=True, exist_ok=True)
    best, history, start = -1.0, [], time.time()
    for epoch in range(a.epochs):
        model.train()
        total = 0.0
        for rows in torch.randperm(len(x))[: steps * 128].view(steps, 128):
            bx, by = augment(x[rows].to(device).float() / 1000), y[rows].to(device)
            known = ~torch.isnan(by)
            with torch.autocast(device, enabled=device == "cuda"):
                logits = model(bx)
            loss = nn.functional.binary_cross_entropy_with_logits(logits.float()[known], by[known])
            opt.zero_grad()
            scaler.scale(loss).backward()
            scaler.unscale_(opt)
            nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            scaler.step(opt)
            scaler.update()
            plan.step()
            total += float(loss.detach())
        pv = predict(model, xv, device)
        score = aucs(yv.numpy(), pv)
        walls = float(np.mean([score[k] for k in OUTPUTS[1:]]))
        history.append({"epoch": epoch, "loss": round(total / steps, 4), **score})
        print(epoch, f"loss {total / steps:.4f}", score, f"{time.time() - start:.0f}s", flush=True)
        if walls > best:
            best = walls
            torch.save({"width": a.width, "state": model.state_dict()}, out / "model.pt")
            np.save(out / "validation.npy", pv)
            summary = {"width": a.width, "seed": a.seed, "epoch": epoch, "validation_auc": score, "mean_wall_auc": round(walls, 4),
                       "parameters": sum(p.numel() for p in model.parameters())}
    (out / "summary.json").write_text(json.dumps({**summary, "history": history}, indent=1))
    print("BEST", summary)


if __name__ == "__main__":
    main()
