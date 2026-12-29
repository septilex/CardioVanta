# From webcam-pulse-detector by thearn, https://github.com/thearn/webcam-pulse-detector (lib/processors.py, 031b9d0).
# Licensed under the Apache License, Version 2.0: docs/licenses/webcam-pulse-detector-LICENSE.txt
# or http://www.apache.org/licenses/LICENSE-2.0
#
# Changed for CardioVanta, 29 December 2026: the parts that need a desktop window, a keyboard or the camera pictures
# (drawing, text, plots, face finder) are removed. run() is given the forehead's three mean colours and the time of each
# picture instead of the picture and the clock. The calculation of the pulse is theirs, unchanged. How many
# pictures it looks at (buffer_size, 250 in the original) can be chosen: the page uses all 20 seconds, for finer steps.
from typing import List, Sequence

import numpy as np


class findFaceGetPulse:

    def __init__(self, buffer_size: int = 250):
        self.fps = 0
        self.buffer_size = buffer_size
        self.data_buffer: List[float] = []
        self.times: List[float] = []
        self.samples: List[float] = []
        self.freqs: np.ndarray = np.array([])
        self.fft: np.ndarray = np.array([])
        self.bpm = 0

    def get_subface_means(self, colours: Sequence[float]) -> float:
        v1, v2, v3 = colours

        return (v1 + v2 + v3) / 3.

    def run(self, colours: Sequence[float], time: float) -> None:
        self.times.append(time)
        vals = self.get_subface_means(colours)

        self.data_buffer.append(vals)
        L = len(self.data_buffer)
        if L > self.buffer_size:
            self.data_buffer = self.data_buffer[-self.buffer_size:]
            self.times = self.times[-self.buffer_size:]
            L = self.buffer_size

        processed = np.array(self.data_buffer)
        self.samples = processed
        if L > 10:
            self.fps = float(L) / (self.times[-1] - self.times[0])
            even_times = np.linspace(self.times[0], self.times[-1], L)
            interpolated = np.interp(even_times, self.times, processed)
            interpolated = np.hamming(L) * interpolated
            interpolated = interpolated - np.mean(interpolated)
            raw = np.fft.rfft(interpolated)
            self.fft = np.abs(raw)
            self.freqs = float(self.fps) / L * np.arange(L // 2 + 1)

            freqs = 60. * self.freqs
            idx = np.where((freqs > 50) & (freqs < 180))

            pruned = self.fft[idx]

            pfreq = freqs[idx]
            self.freqs = pfreq
            self.fft = pruned

            # Check if pruned array is empty before finding argmax
            if pruned.size > 0:
                idx2 = np.argmax(pruned)
                self.bpm = self.freqs[idx2] # Calculate bpm only if idx2 is valid
