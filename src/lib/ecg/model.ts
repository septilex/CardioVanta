/**
 * Runs the ECG infarct model (public/models/ecg/1.0.0/model.onnx) in the browser, so an ECG never leaves the computer.
 *
 * The network is small and uses six kinds of step, so its forward pass is written out here instead of downloading a
 * general ONNX runtime of several megabytes. The weights are read from the tested file itself, after its SHA-256 is
 * checked, and a test compares the answers with onnxruntime's.
 */
import META from "../../../public/models/ecg/1.0.0/metadata.json";

export const LEADS = META.leads;
export const SAMPLES = 1000;
export const HZ = 100;

interface Tensor {
  dims: number[];
  data: Float32Array;
}
export type Weights = Map<string, Tensor>;

/** The float tensors of an ONNX file. Only the few protobuf fields that hold them are read. */
export function readWeights(file: Uint8Array): Weights {
  const weights: Weights = new Map();
  const text = new TextDecoder();
  const varint = (b: Uint8Array, at: { i: number }) => {
    let value = 0;
    for (let scale = 1; ; scale *= 128) {
      const byte = b[at.i++];
      value += (byte & 127) * scale;
      if (byte < 128) return value;
    }
  };
  /** Calls back for each field: a number for a varint, bytes for a length-delimited field. */
  const fields = (b: Uint8Array, each: (field: number, value: number | Uint8Array) => void) => {
    const at = { i: 0 };
    while (at.i < b.length) {
      const key = varint(b, at);
      const wire = key & 7;
      if (wire === 0) each(key >>> 3, varint(b, at));
      else if (wire === 2) {
        const length = varint(b, at);
        each(key >>> 3, b.subarray(at.i, (at.i += length)));
      } else if (wire === 5) at.i += 4;
      else if (wire === 1) at.i += 8;
      else throw new Error("The ECG model file could not be read.");
    }
  };
  const tensor = (b: Uint8Array) => {
    const dims: number[] = [];
    let name = "";
    let type = 0;
    let raw: Uint8Array | undefined;
    fields(b, (field, value) => {
      if (field === 1 && typeof value === "number") dims.push(value);
      else if (field === 1) for (const at = { i: 0 }; at.i < (value as Uint8Array).length; ) dims.push(varint(value as Uint8Array, at));
      else if (field === 2) type = value as number;
      else if (field === 8) name = text.decode(value as Uint8Array);
      else if (field === 9) raw = value as Uint8Array;
    });
    if (type === 1 && raw) weights.set(name, { dims, data: new Float32Array(raw.slice().buffer) });
  };
  fields(file, (field, graph) => {
    if (field === 7) fields(graph as Uint8Array, (f, value) => f === 5 && tensor(value as Uint8Array));
  });
  return weights;
}

/** A signal of several channels, one after the other in `data`. */
interface Signal {
  channels: number;
  length: number;
  data: Float32Array;
}

function conv(x: Signal, weights: Weights, name: string, stride: number): Signal {
  const w = weights.get(`${name}.weight`);
  const bias = weights.get(`${name}.weight_bias`);
  if (!w || !bias || w.dims[1] !== x.channels) throw new Error("The ECG model file is not the expected one.");
  const [channels, inputs, kernel] = w.dims;
  const pad = kernel >> 1;
  const length = Math.floor((x.length - 1) / stride) + 1; // every kernel is odd and padded by half
  const data = new Float32Array(channels * length);
  for (let c = 0; c < channels; c++) {
    const row = data.subarray(c * length, (c + 1) * length).fill(bias.data[c]);
    for (let i = 0; i < inputs; i++) {
      const from = x.data.subarray(i * x.length, (i + 1) * x.length);
      for (let k = 0; k < kernel; k++) {
        const v = w.data[(c * inputs + i) * kernel + k];
        const shift = k - pad;
        const first = Math.max(0, Math.ceil(-shift / stride));
        const last = Math.min(length - 1, Math.floor((x.length - 1 - shift) / stride));
        for (let t = first, s = first * stride + shift; t <= last; t++, s += stride) row[t] += v * from[s];
      }
    }
  }
  return { channels, length, data };
}

function relu(x: Signal): Signal {
  for (let i = 0; i < x.data.length; i++) if (x.data[i] < 0) x.data[i] = 0;
  return x;
}

/** Microvolts in (12 leads x 1000 samples, lead after lead); probabilities out, in META.outputs order. */
export function runModel(weights: Weights, microvolts: ArrayLike<number>): number[] {
  const input = new Float32Array(LEADS.length * SAMPLES);
  for (let lead = 0; lead < LEADS.length; lead++) {
    const at = lead * SAMPLES;
    let mean = 0;
    for (let t = 0; t < SAMPLES; t++) mean += microvolts[at + t] / 1000 / SAMPLES;
    for (let t = 0; t < SAMPLES; t++) input[at + t] = Math.max(-5, Math.min(5, microvolts[at + t] / 1000 - mean));
  }
  let x = relu(conv({ channels: LEADS.length, length: SAMPLES, data: input }, weights, "net.stem.0", 1));
  for (let block = 0; block < 5; block++) {
    const name = `net.blocks.${block}`;
    const path = conv(relu(conv(x, weights, `${name}.path.0`, 2)), weights, `${name}.path.4`, 1);
    const skip = conv(x, weights, `${name}.skip.0`, 2);
    for (let i = 0; i < path.data.length; i++) path.data[i] += skip.data[i];
    x = relu(path);
  }
  const summary = new Float32Array(x.channels * 2); // each channel's mean, then each channel's largest value
  for (let c = 0; c < x.channels; c++) {
    const row = x.data.subarray(c * x.length, (c + 1) * x.length);
    let sum = 0;
    let most = -Infinity;
    for (const v of row) {
      sum += v;
      if (v > most) most = v;
    }
    summary[c] = sum / x.length;
    summary[x.channels + c] = most;
  }
  const head = weights.get("net.head.1.weight")!;
  const offset = weights.get("net.head.1.bias")!;
  return META.outputs.map((_, o) => {
    let logit = offset.data[o];
    for (let i = 0; i < summary.length; i++) logit += head.data[o * summary.length + i] * summary[i];
    return 1 / (1 + Math.exp(-logit));
  });
}

let loading: Promise<Weights> | null = null;

/** The model, downloaded once and checked against the SHA-256 of the file that was tested. */
export function loadModel(): Promise<Weights> {
  loading ??= (async () => {
    const res = await fetch(`/models/ecg/${META.version}/model.onnx?v=${META.model_sha256.slice(0, 10)}`);
    if (!res.ok) throw new Error("The ECG model could not be downloaded.");
    const file = await res.arrayBuffer();
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", file)), (b) => b.toString(16).padStart(2, "0")).join("");
    if (hash !== META.model_sha256) throw new Error("The ECG model file is not the one that was tested, so it was not used.");
    return readWeights(new Uint8Array(file));
  })();
  loading.catch(() => (loading = null)); // a failed download can be tried again
  return loading;
}
