"""HeartPy's heartbeat finder, from https://github.com/paulvangentcom/heartrate_analysis_python (version ef48d23).

MIT License

Copyright (c) 2021 Paul van Gent

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

Changed for CardioVanta, 29 December 2026: only the functions that find and check beats are kept, without their long
descriptions and without breathing, stress, frequency and plotting. process() has the matching steps removed. The rest of
the code is theirs, unchanged. HeartPy takes four small tools from SciPy, which our online server does not have; the first
four functions below do the same with NumPy (backend/tests/test_heartpy.py compares the answers with the original).
"""
import numpy as np


# ---- in place of SciPy ----

def uniform_filter1d(data, size):
    padded = np.pad(data, (size // 2, size - size // 2 - 1), mode='symmetric')
    sums = np.cumsum(np.insert(padded, 0, 0.0))
    return (sums[size:] - sums[:-size]) / size


def resample(data, num):
    spectrum = np.fft.rfft(data)
    if len(data) % 2 == 0:
        spectrum[-1] *= 0.5
    return np.fft.irfft(spectrum, num) * (num / len(data))


def iirnotch(w0, Q, fs):
    w0 = 2 * np.pi * w0 / fs
    gain = 1.0 / (1.0 + np.tan(w0 / Q / 2.0))
    middle = -2.0 * np.cos(w0)
    return gain * np.array([1.0, middle, 1.0]), np.array([1.0, gain * middle, 2.0 * gain - 1.0])


def filtfilt(b, a, data):
    edge = 9
    x = np.concatenate((2 * data[0] - data[edge:0:-1], data, 2 * data[-1] - data[-2:-edge - 2:-1]))
    # the filter's state when it has long seen a steady 1
    level = b.sum() / a.sum()
    start = np.array([level - b[0], b[2] - a[2] * level])
    for _ in range(2):
        s1, s2 = start * x[0]
        out = np.empty_like(x)
        for i, v in enumerate(x):
            y = b[0] * v + s1
            s1 = b[1] * v - a[1] * y + s2
            s2 = b[2] * v - a[2] * y
            out[i] = y
        x = out[::-1]
    return x[edge:-edge]


# ---- HeartPy ----

class BadSignalWarning(UserWarning):
    pass


def rolling_mean(data, windowsize, sample_rate):

    rol_mean = uniform_filter1d(np.asarray(data, dtype='float'), size=int(windowsize*sample_rate))
    return rol_mean


def MAD(data):
    med = np.median(data)
    return np.median(np.abs(data - med))


def remove_baseline_wander(data, sample_rate, cutoff=0.05):
    b, a = iirnotch(cutoff, Q = 0.005, fs = sample_rate)
    return filtfilt(b, a, data)


def scale_data(data, lower=0, upper=1024):

    rng = np.max(data) - np.min(data)
    minimum = np.min(data)
    data = (upper - lower) * ((data - minimum) / rng) + lower
    return data


def calc_rr(peaklist, sample_rate, working_data={}):
    peaklist = np.array(peaklist) #cast numpy array to be sure or correct array type

    #delete first peak if within first 150ms (signal might start mid-beat after peak)
    if len(peaklist) > 0:
        if peaklist[0] <= ((sample_rate / 1000.0) * 150):
            peaklist = np.delete(peaklist, 0)
            working_data['ybeat'] = np.delete(working_data['ybeat'], 0)
    working_data['peaklist'] = peaklist # Make sure, peaklist is always an np.array

    rr_list = (np.diff(peaklist) / sample_rate) * 1000.0
    rr_indices = [(peaklist[i], peaklist[i+1]) for i in range(len(peaklist) - 1)]
    rr_diff = np.abs(np.diff(rr_list))
    rr_sqdiff = np.power(rr_diff, 2)
    working_data['RR_list'] = rr_list
    working_data['RR_indices'] = rr_indices
    working_data['RR_diff'] = rr_diff
    working_data['RR_sqdiff'] = rr_sqdiff
    return working_data


def update_rr(working_data={}):
    rr_source = working_data['RR_list']
    b_peaklist = working_data['binary_peaklist']
    rr_list = np.array([rr_source[i] for i in range(len(rr_source)) if b_peaklist[i] + b_peaklist[i+1] == 2])
    rr_mask = np.array([0 if (b_peaklist[i] + b_peaklist[i+1] == 2) else 1 for i in range(len(rr_source))])
    rr_masked = np.ma.array(rr_source, mask=rr_mask)
    rr_diff = np.abs(np.diff(rr_masked))
    rr_diff = rr_diff[~rr_diff.mask]
    rr_sqdiff = np.power(rr_diff, 2)

    working_data['RR_masklist'] = rr_mask
    working_data['RR_list_cor'] = rr_list
    working_data['RR_diff'] = rr_diff
    working_data['RR_sqdiff'] = rr_sqdiff

    return working_data


def calc_ts_measures(rr_list, rr_diff, rr_sqdiff, measures={}, working_data={}):

    measures['bpm'] = 60000 / np.mean(rr_list)
    measures['ibi'] = np.mean(rr_list)

    ##TODO:
    measures['sdnn'] = np.std(rr_list)
    measures['sdsd'] = np.std(rr_diff)
    measures['rmssd'] = np.sqrt(np.mean(rr_sqdiff))
    nn20 = rr_diff[np.where(rr_diff > 20.0)]
    nn50 = rr_diff[np.where(rr_diff > 50.0)]
    working_data['nn20'] = nn20
    working_data['nn50'] = nn50
    try:
        measures['pnn20'] = float(len(nn20)) / float(len(rr_diff))
    except:
        measures['pnn20'] = np.nan
    try:
        measures['pnn50'] = float(len(nn50)) / float(len(rr_diff))
    except:
        measures['pnn50'] = np.nan
    measures['hr_mad'] = MAD(rr_list)

    return working_data, measures


def detect_peaks(hrdata, rol_mean, ma_perc, sample_rate, update_dict=True, working_data={}):
    rmean = np.array(rol_mean)

    #rol_mean = rmean + ((rmean / 100) * ma_perc)
    mn = np.mean(rmean / 100) * ma_perc
    rol_mean = rmean + mn

    peaksx = np.where((hrdata > rol_mean))[0]
    peaksy = hrdata[peaksx]
    peakedges = np.concatenate((np.array([0]),
                                (np.where(np.diff(peaksx) > 1)[0]),
                                np.array([len(peaksx)])))
    peaklist = []

    for i in range(0, len(peakedges)-1):
        try:
            y_values = peaksy[peakedges[i]:peakedges[i+1]].tolist()
            peaklist.append(peaksx[peakedges[i] + y_values.index(max(y_values))])
        except:
            pass

    if update_dict:
        working_data['peaklist'] = peaklist
        working_data['ybeat'] = [hrdata[x] for x in peaklist]
        working_data['rolling_mean'] = rol_mean
        working_data = calc_rr(working_data['peaklist'], sample_rate,
                               working_data=working_data)
        if len(working_data['RR_list']) > 0:
            working_data['rrsd'] = np.std(working_data['RR_list'])
        else:
            working_data['rrsd'] = np.inf
        return working_data
    else:
        return peaklist, working_data


def fit_peaks(hrdata, rol_mean, sample_rate, bpmmin=40, bpmmax=180, working_data={}):

    # moving average values to test
    ma_perc_list = [5, 10, 15, 20, 25, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120, 150, 200, 300]

    rrsd = []
    valid_ma = []

    for ma_perc in ma_perc_list:
        working_data = detect_peaks(hrdata, rol_mean, ma_perc, sample_rate,
                                    update_dict=True, working_data=working_data)
        bpm = ((len(working_data['peaklist'])/(len(hrdata)/sample_rate))*60)
        rrsd.append([working_data['rrsd'], bpm, ma_perc])

    for _rrsd, _bpm, _ma_perc in rrsd:
        if (_rrsd > 0.1) and ((bpmmin <= _bpm <= bpmmax)):
            valid_ma.append([_rrsd, _ma_perc])

    if len(valid_ma) > 0:
        working_data['best'] = min(valid_ma, key=lambda t: t[0])[1]
        working_data = detect_peaks(hrdata, rol_mean, min(valid_ma, key=lambda t: t[0])[1],
                                    sample_rate, update_dict=True, working_data=working_data)
        return working_data
    else:
        raise BadSignalWarning('\n----------------\nCould not determine best fit for \
given signal. Please check the source signal.\n Probable causes:\n- detected heart rate falls \
outside of bpmmin<->bpmmax constraints\n- no detectable heart rate present in signal\n\
- very noisy signal (consider filtering and scaling)\nIf you\'re sure the signal contains heart\
rate data, consider filtering and/or scaling first.\n----------------\n')


def check_peaks(rr_arr, peaklist, ybeat, reject_segmentwise=False, working_data={}):

    rr_arr = np.array(rr_arr)
    peaklist = np.array(peaklist)
    ybeat = np.array(ybeat)

    # define RR range as mean +/- 30%, with a minimum of 300
    mean_rr = np.mean(rr_arr)
    thirty_perc = 0.3 * mean_rr
    if thirty_perc <= 300:
        upper_threshold = mean_rr + 300
        lower_threshold = mean_rr - 300
    else:
        upper_threshold = mean_rr + thirty_perc
        lower_threshold = mean_rr - thirty_perc

    # identify peaks to exclude based on RR interval
    rem_idx = np.where((rr_arr <= lower_threshold) | (rr_arr >= upper_threshold))[0] + 1

    working_data['removed_beats'] = peaklist[rem_idx]
    working_data['removed_beats_y'] = ybeat[rem_idx]
    working_data['binary_peaklist'] = np.asarray([0 if x in working_data['removed_beats']
                                                  else 1 for x in peaklist])

    if reject_segmentwise:
        working_data = check_binary_quality(peaklist, working_data['binary_peaklist'],
                                            working_data=working_data)

    working_data = update_rr(working_data=working_data)

    return working_data


def check_binary_quality(peaklist, binary_peaklist, maxrejects=3, working_data={}):
    idx = 0
    working_data['rejected_segments'] = []
    for i in range(int(len(binary_peaklist) / 10)):
        if np.bincount(binary_peaklist[idx:idx + 10])[0] > maxrejects:
            binary_peaklist[idx:idx + 10] = [0 for i in range(len(binary_peaklist[idx:idx+10]))]
            if idx + 10 < len(peaklist):
                working_data['rejected_segments'].append((peaklist[idx], peaklist[idx + 10]))
            else:
                working_data['rejected_segments'].append((peaklist[idx], peaklist[-1]))
        idx += 10
    return working_data


def process(hrdata, sample_rate, windowsize=0.75, bpmmin=40, bpmmax=180, reject_segmentwise=False,
            measures=None, working_data=None):

    #initialize dicts if needed
    if measures == None:
        measures = {}

    if working_data == None:
        working_data = {}

    assert np.asarray(hrdata).ndim == 1, 'error: multi-dimensional data passed to process() \
function. Please supply a 1d array or list containing heart rate signal data. \n\nDid you perhaps \
include an index column?'

    # check that the data has positive baseline for the moving average algorithm to work
    bl_val = np.percentile(hrdata, 0.1)
    if bl_val < 0:
        hrdata = hrdata + abs(bl_val)

    working_data['hr'] = hrdata
    working_data['sample_rate'] = sample_rate

    rol_mean = rolling_mean(hrdata, windowsize, sample_rate)

    working_data = fit_peaks(hrdata, rol_mean, sample_rate, bpmmin=bpmmin,
                             bpmmax=bpmmax, working_data=working_data)

    working_data = calc_rr(working_data['peaklist'], sample_rate, working_data=working_data)

    working_data = check_peaks(working_data['RR_list'], working_data['peaklist'], working_data['ybeat'],
                               reject_segmentwise, working_data=working_data)

    working_data, measures = calc_ts_measures(working_data['RR_list_cor'], working_data['RR_diff'],
                                              working_data['RR_sqdiff'], measures=measures,
                                              working_data=working_data)

    return working_data, measures


# ---- how CardioVanta calls it: HeartPy's own guide for ECGs (examples/5_noisy_ECG) ----

UPSAMPLE = 4


def read_lead(lead, sample_rate):
    """The heart rate and the beats (in samples) of one lead, or None when HeartPy finds none."""
    filtered = remove_baseline_wander(np.asarray(lead, dtype='float'), sample_rate)
    if not np.ptp(filtered) > 0:
        return None
    resampled = resample(filtered, len(filtered) * UPSAMPLE)
    try:
        working_data, measures = process(scale_data(resampled), sample_rate * UPSAMPLE)
    except BadSignalWarning:
        return None
    if len(working_data['RR_list_cor']) == 0:
        return None
    beats = working_data['peaklist'][working_data['binary_peaklist'] == 1]
    return float(measures['bpm']), (beats / UPSAMPLE).tolist()


def read_ecg(leads, sample_rate):
    """The middle rate of all leads, and one lead's beats; None unless more than half of the leads agree within 5."""
    found = [read_lead(lead, sample_rate) for lead in leads]
    rates = [f[0] for f in found if f]
    if not rates:
        return None
    rate = float(np.median(rates))
    agree = [f for f in found if f and abs(f[0] - rate) <= 5]
    if len(agree) * 2 <= len(leads):
        return None
    return rate, min(agree, key=lambda f: abs(f[0] - rate))[1]
