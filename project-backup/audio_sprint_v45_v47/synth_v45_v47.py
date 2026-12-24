#!/usr/bin/env python3
"""
Starfall RTS — v45/v46/v47 Procedural AAA SFX Synthesizer
Pure NumPy (48 kHz Stereo) — Zero-cost, commercially safe procedural foley.
No raw sine test tones or harsh buzzes; uses filtered noise, OLA swept filters,
modal resonator banks, soft saturation, sub-punch envelopes, and stereo convolution reverb.
"""

import os
import math
import wave
import numpy as np

SR = 48000
OUT_WAV_DIR = "/workspace/audio_sprint_v45_v47/wav"
os.makedirs(OUT_WAV_DIR, exist_ok=True)


def make_rng(seed: int) -> np.random.Generator:
    return np.random.default_rng(seed)


def db_to_lin(db: float) -> float:
    return 10.0 ** (db / 20.0)


def lin_to_db(x: float) -> float:
    return 20.0 * math.log10(max(abs(x), 1e-12))


def to_stereo(x: np.ndarray, pan: float = 0.0) -> np.ndarray:
    """Convert mono or stereo array to (N, 2) float64. pan in [-1, 1]."""
    if x.ndim == 2 and x.shape[1] == 2:
        return x.astype(np.float64, copy=False)
    ang = (pan + 1.0) * 0.25 * math.pi
    l = math.cos(ang)
    r = math.sin(ang)
    return np.column_stack([x * l, x * r]).astype(np.float64)


def soft_clip(x: np.ndarray, drive: float = 1.5) -> np.ndarray:
    return np.tanh(x * drive) / math.tanh(drive)


def fft_filter(x: np.ndarray, f_low: float = 0.0, f_high: float = 24000.0, order: float = 4.0) -> np.ndarray:
    """Smooth zero-phase Butterworth-magnitude frequency-domain filter (mono or stereo)."""
    mono = (x.ndim == 1)
    arr = x[:, None] if mono else x
    n = arr.shape[0]
    nfft = 1 << (n - 1).bit_length()
    freqs = np.fft.rfftfreq(nfft, 1.0 / SR)
    H = np.ones_like(freqs)
    if f_low > 1.0:
        H *= 1.0 / np.sqrt(1.0 + (f_low / np.maximum(freqs, 1e-3)) ** (2.0 * order))
        H[0] = 0.0
    if f_high < SR * 0.49:
        H *= 1.0 / np.sqrt(1.0 + (freqs / max(f_high, 1.0)) ** (2.0 * order))
    X = np.fft.rfft(arr, n=nfft, axis=0)
    y = np.fft.irfft(X * H[:, None], n=nfft, axis=0)[:n]
    return y[:, 0] if mono else y


def ola_swept_bpf(x: np.ndarray, f_curve: np.ndarray, q: float = 2.0, win_size: int = 512) -> np.ndarray:
    """Fast overlap-add time-varying resonant bandpass filter (mono or stereo)."""
    mono = (x.ndim == 1)
    arr = x[:, None] if mono else x
    n, ch = arr.shape
    hop = win_size // 4
    win = np.hanning(win_size)
    # Normalization factor for 75% overlap Hanning
    norm = np.sum(win ** 2) / hop
    nfft = win_size * 2
    freqs = np.fft.rfftfreq(nfft, 1.0 / SR)
    out = np.zeros((n + win_size, ch), dtype=np.float64)
    padded = np.pad(arr, ((0, win_size), (0, 0)))

    for pos in range(0, n, hop):
        fc = float(f_curve[min(pos, len(f_curve) - 1)])
        fc = max(30.0, min(SR * 0.45, fc))
        bw = fc / max(q, 0.35)
        # Smooth resonant peak response
        df = freqs - fc
        H = 1.0 / np.sqrt(1.0 + (df / (bw * 0.5)) ** 2)
        H[0] = 0.0
        block = padded[pos:pos + win_size] * win[:, None]
        B = np.fft.rfft(block, n=nfft, axis=0)
        yb = np.fft.irfft(B * H[:, None], n=nfft, axis=0)[:win_size] * win[:, None]
        out[pos:pos + win_size] += yb / norm

    y = out[:n]
    return y[:, 0] if mono else y


def ola_swept_lpf(x: np.ndarray, f_curve: np.ndarray, order: float = 3.0, win_size: int = 512) -> np.ndarray:
    """Fast overlap-add time-varying lowpass filter (mono or stereo)."""
    mono = (x.ndim == 1)
    arr = x[:, None] if mono else x
    n, ch = arr.shape
    hop = win_size // 4
    win = np.hanning(win_size)
    norm = np.sum(win ** 2) / hop
    nfft = win_size * 2
    freqs = np.fft.rfftfreq(nfft, 1.0 / SR)
    out = np.zeros((n + win_size, ch), dtype=np.float64)
    padded = np.pad(arr, ((0, win_size), (0, 0)))

    for pos in range(0, n, hop):
        fc = float(f_curve[min(pos, len(f_curve) - 1)])
        fc = max(40.0, min(SR * 0.48, fc))
        H = 1.0 / np.sqrt(1.0 + (freqs / fc) ** (2.0 * order))
        block = padded[pos:pos + win_size] * win[:, None]
        B = np.fft.rfft(block, n=nfft, axis=0)
        yb = np.fft.irfft(B * H[:, None], n=nfft, axis=0)[:win_size] * win[:, None]
        out[pos:pos + win_size] += yb / norm

    y = out[:n]
    return y[:, 0] if mono else y


def pink_noise(n: int, rng: np.random.Generator) -> np.ndarray:
    w = rng.standard_normal(n)
    nfft = 1 << (n - 1).bit_length()
    freqs = np.fft.rfftfreq(nfft, 1.0 / SR)
    H = 1.0 / np.sqrt(np.maximum(freqs, 20.0) / 20.0)
    H[0] = 0.0
    y = np.fft.irfft(np.fft.rfft(w, n=nfft) * H, n=nfft)[:n]
    return y / (np.std(y) + 1e-12)


def sub_punch(n: int, f_start: float, f_end: float, tau_pitch: float, tau_amp: float, drive: float = 1.6) -> np.ndarray:
    t = np.arange(n, dtype=np.float64) / SR
    f = f_end + (f_start - f_end) * np.exp(-t / max(tau_pitch, 1e-4))
    phase = 2.0 * math.pi * np.cumsum(f) / SR
    env = np.exp(-t / max(tau_amp, 1e-4)) * (1.0 - np.exp(-t / 0.0015))
    return soft_clip(np.sin(phase) * env, drive=drive)


def modal_bank(n: int, freqs, decays, amps, rng: np.random.Generator,
               pitch_drop: float = 0.0, stereo_spread: float = 0.45,
               attack_ms: float = 1.2) -> np.ndarray:
    """Stereo damped modal resonator bank with subtle phase randomization & optional pitch drop."""
    t = np.arange(n, dtype=np.float64) / SR
    atk = 1.0 - np.exp(-t / max(attack_ms * 1e-3, 1e-4))
    out = np.zeros((n, 2), dtype=np.float64)
    for f0, dec, amp in zip(freqs, decays, amps):
        if f0 >= SR * 0.46 or amp <= 0:
            continue
        ph = rng.uniform(0, 2.0 * math.pi)
        if pitch_drop != 0.0:
            f_inst = f0 * (1.0 + pitch_drop * np.exp(-t / max(dec * 0.4, 0.01)))
            phase = 2.0 * math.pi * np.cumsum(f_inst) / SR + ph
        else:
            phase = 2.0 * math.pi * f0 * t + ph
        sig = np.sin(phase) * np.exp(-t / max(dec, 1e-4)) * atk * amp
        pan = rng.uniform(-stereo_spread, stereo_spread)
        out += to_stereo(sig, pan)
    return out


def conv_reverb(stereo: np.ndarray, rt60: float = 0.55, predelay_ms: float = 8.0,
                damp_hz: float = 4200.0, wet: float = 0.22, seed: int = 999) -> np.ndarray:
    """Fast FFT-convolved stereo diffused reverb with early reflections."""
    rng = make_rng(seed)
    n_ir = int(SR * min(max(rt60 * 1.15, 0.15), 2.5))
    t = np.arange(n_ir, dtype=np.float64) / SR
    tau = rt60 / 6.907755
    ir = rng.standard_normal((n_ir, 2)) * np.exp(-t[:, None] / max(tau, 0.02))
    # Smooth fade-in of reverb tail
    ir *= (1.0 - np.exp(-t[:, None] / 0.012))
    ir = fft_filter(ir, f_low=90.0, f_high=damp_hz, order=2.5)
    # Add a few early reflection taps
    for ms, g, p in [(9.0, 0.45, -0.5), (17.0, 0.35, 0.55), (29.0, 0.25, -0.3), (43.0, 0.18, 0.35)]:
        idx = int(ms * 1e-3 * SR)
        if idx < n_ir:
            ir[idx] += to_stereo(np.array([g]), p)[0]
    ir /= (np.sqrt(np.sum(ir ** 2)) + 1e-12)

    n = stereo.shape[0]
    pd = int(predelay_ms * 1e-3 * SR)
    nfft = 1 << (n + n_ir + pd - 1).bit_length()
    S = np.fft.rfft(stereo, n=nfft, axis=0)
    R = np.fft.rfft(ir, n=nfft, axis=0)
    rev = np.fft.irfft(S * R, n=nfft, axis=0)[:n]
    if pd > 0 and pd < n:
        rev = np.vstack([np.zeros((pd, 2)), rev[:-pd]])
    return stereo * (1.0 - wet * 0.3) + rev * wet


def place(buf: np.ndarray, sig: np.ndarray, offset_s: float, gain: float = 1.0) -> None:
    sig_s = to_stereo(sig)
    idx = int(round(offset_s * SR))
    if idx >= buf.shape[0]:
        return
    if idx < 0:
        sig_s = sig_s[-idx:]
        idx = 0
    end = min(buf.shape[0], idx + sig_s.shape[0])
    buf[idx:end] += sig_s[:end - idx] * gain


def master_and_save(name: str, stereo: np.ndarray, target_rms_db: float = -16.5,
                    ceiling_db: float = -2.2, tight_onset: bool = True) -> dict:
    """DC-block, trim onset if tight_onset, normalize RMS, soft-limit to ceiling_db, write 16-bit 48kHz WAV."""
    x = to_stereo(stereo).astype(np.float64)
    # Remove DC offset & sub-sonic rumble < 22 Hz
    x = fft_filter(x, f_low=22.0, f_high=21500.0, order=2.0)

    # Trim accidental leading silence for interactive cues so onset <= ~8 ms
    if tight_onset:
        env = np.max(np.abs(x), axis=1)
        pk = float(np.max(env))
        if pk > 1e-6:
            above = np.where(env >= pk * 0.04)[0]
            if len(above) > 0 and above[0] > int(0.004 * SR):
                start = max(0, above[0] - int(0.002 * SR))
                x = x[start:]

    # Smooth micro fade-in (1.5 ms) and fade-out (18 ms)
    fi = min(int(0.0015 * SR), x.shape[0] // 4)
    fo = min(int(0.018 * SR), x.shape[0] // 3)
    if fi > 1:
        x[:fi] *= np.linspace(0.0, 1.0, fi)[:, None]
    if fo > 1:
        x[-fo:] *= np.linspace(1.0, 0.0, fo)[:, None]

    # Active-region RMS normalization
    env = np.max(np.abs(x), axis=1)
    pk = float(np.max(env)) + 1e-12
    active = x[env > pk * 0.05]
    rms = float(np.sqrt(np.mean(active ** 2))) if len(active) > 0 else float(np.sqrt(np.mean(x ** 2)))
    gain = db_to_lin(target_rms_db) / max(rms, 1e-9)
    # Prevent over-boosting super short transients
    gain = min(gain, db_to_lin(ceiling_db) / pk * 2.4)
    x = x * gain

    # Smooth peak limiter to ceiling_db (leaves >= 1.2 dB headroom for OGG/AAC intersample peaks)
    ceil = db_to_lin(ceiling_db)
    abs_x = np.max(np.abs(x), axis=1)
    if np.max(abs_x) > ceil:
        # Soft-knee limiting above 0.72 * ceil
        knee = ceil * 0.72
        over = np.maximum(abs_x - knee, 0.0)
        compressed = knee + (ceil - knee) * np.tanh(over / max(ceil - knee, 1e-6))
        scale = np.where(abs_x > knee, compressed / np.maximum(abs_x, 1e-12), 1.0)
        x = x * scale[:, None]
    # Final hard safety clamp at ceiling_db
    mx = float(np.max(np.abs(x)))
    if mx > ceil:
        x = x * (ceil / mx)

    path = os.path.join(OUT_WAV_DIR, f"{name}.wav")
    pcm = np.clip(np.round(x * 32767.0), -32768, 32767).astype(np.int16)
    with wave.open(path, "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())

    return {
        "name": name,
        "dur": round(x.shape[0] / SR, 3),
        "wav_peak_db": round(lin_to_db(float(np.max(np.abs(x)))), 2),
    }


# ==============================================================================
# PACK A — v45 Direct Control (Ground & Orbital Space)
# ==============================================================================

def gen_dc_dive_whoosh():
    rng = make_rng(101)
    n = int(SR * 0.78)
    t = np.arange(n) / SR
    buf = np.zeros((n, 2))
    # Swept wind rush: high -> low -> mid lock
    nz = np.column_stack([pink_noise(n, rng), pink_noise(n, rng)])
    f_curve = 2400.0 * np.exp(-t / 0.19) + 220.0 + 380.0 * np.exp(-((t - 0.36) / 0.09) ** 2)
    whoosh = ola_swept_bpf(nz, f_curve, q=1.7)
    env = np.sin(np.clip(t / 0.72, 0, 1) * math.pi) ** 0.75 * np.exp(-np.maximum(t - 0.38, 0) / 0.22)
    buf += whoosh * env[:, None] * 0.85
    # Sub lock-in thump at 0.34s
    place(buf, sub_punch(int(SR * 0.35), 140, 38, 0.06, 0.14, drive=1.5), 0.32, 0.85)
    # Visor HUD engage mechanical click at 0.35s
    click_n = int(SR * 0.12)
    click = modal_bank(click_n, [920, 1840, 3150], [0.025, 0.02, 0.015], [0.6, 0.45, 0.25], rng)
    place(buf, click, 0.34, 0.55)
    buf = conv_reverb(buf, rt60=0.45, wet=0.18, seed=1011)
    return master_and_save("SFX_DC_Dive_Whoosh_01", buf, target_rms_db=-16.5, tight_onset=False)


def gen_dc_snapback():
    rng = make_rng(102)
    n = int(SR * 0.56)
    t = np.arange(n) / SR
    buf = np.zeros((n, 2))
    nz = np.column_stack([pink_noise(n, rng), pink_noise(n, rng)])
    f_curve = 280.0 + 2200.0 * (1.0 - np.exp(-t / 0.22))
    whoosh = ola_swept_bpf(nz, f_curve, q=1.8)
    env = np.sin(np.clip(t / 0.50, 0, 1) * math.pi) ** 0.7
    buf += whoosh * env[:, None] * 0.8
    # Crisp optical zoom-out click at start
    click = modal_bank(int(SR * 0.09), [1100, 2350, 3900], [0.02, 0.018, 0.012], [0.55, 0.4, 0.25], rng)
    place(buf, click, 0.002, 0.65)
    place(buf, sub_punch(int(SR * 0.18), 95, 160, 0.05, 0.08, drive=1.2), 0.002, 0.4)
    buf = conv_reverb(buf, rt60=0.35, wet=0.15, seed=1021)
    return master_and_save("SFX_DC_SnapBack_01", buf, target_rms_db=-17.0, tight_onset=True)


def gen_dc_rifle_fire(variant: int):
    rng = make_rng(103 + variant)
    n = int(SR * (0.42 if variant == 1 else 0.44))
    t = np.arange(n) / SR
    buf = np.zeros((n, 2))
    # 1. Razor-sharp ballistic transient crack
    crack = fft_filter(rng.standard_normal(n), 900, 9500, order=2.5) * np.exp(-t / 0.009)
    buf += to_stereo(soft_clip(crack * 2.2, 2.0), 0.0) * 0.95
    # 2. Dense mid-range ballistic bark
    bark = fft_filter(np.column_stack([pink_noise(n, rng), pink_noise(n, rng)]), 320, 3400, order=2.5)
    bark *= np.exp(-t[:, None] / (0.042 if variant == 1 else 0.048))
    buf += soft_clip(bark * 1.8, 1.9) * 0.75
    # 3. Chest-thumping sub punch
    f_hi = 195 if variant == 1 else 210
    f_lo = 46 if variant == 1 else 50
    buf += to_stereo(sub_punch(n, f_hi, f_lo, 0.018, 0.075, drive=2.0), 0.0) * 0.95
    # 4. Subtle sci-fi plasma harmonic zing (textured, swept, never raw sine)
    p_nz = rng.standard_normal(n)
    p_curve = (1900 if variant == 1 else 2150) * np.exp(-t / 0.055) + 380
    plasma = ola_swept_bpf(p_nz, p_curve, q=4.5) * np.exp(-t / 0.065)
    buf += to_stereo(soft_clip(plasma * 1.5, 1.6), 0.05 if variant == 1 else -0.05) * 0.42
    # 5. Mechanical bolt snap
    bolt = modal_bank(int(SR * 0.08), [1450, 2900, 4600], [0.015, 0.012, 0.008], [0.5, 0.35, 0.2], rng)
    place(buf, bolt, 0.003, 0.45)
    buf = conv_reverb(buf, rt60=0.38, predelay_ms=6.0, damp_hz=3600, wet=0.22, seed=1030 + variant)
    return master_and_save(f"SFX_DC_Rifle_Fire_0{variant}", buf, target_rms_db=-14.5, tight_onset=True)


def gen_dc_rifle_reload():
    rng = make_rng(105)
    n = int(SR * 1.25)
    buf = np.zeros((n, 2))
    # Stage 1: Mag release click + slide out (0.00 - 0.26s)
    c1 = modal_bank(int(SR * 0.08), [1300, 2700, 4200], [0.016, 0.012, 0.009], [0.6, 0.4, 0.25], rng)
    place(buf, c1, 0.002, 0.75)
    sl_n = int(SR * 0.20)
    t_sl = np.arange(sl_n) / SR
    slide = fft_filter(pink_noise(sl_n, rng), 800, 4200) * np.sin(t_sl / 0.20 * math.pi)
    place(buf, to_stereo(slide, -0.15), 0.04, 0.35)
    # Stage 2: Firm mag-in thud + magnetic lock click (0.46s)
    place(buf, sub_punch(int(SR * 0.14), 160, 58, 0.02, 0.045, drive=1.6), 0.46, 0.85)
    c2 = modal_bank(int(SR * 0.10), [780, 1650, 3200, 5100], [0.028, 0.022, 0.015, 0.010], [0.7, 0.55, 0.35, 0.2], rng)
    place(buf, c2, 0.465, 0.85)
    # Stage 3: Bolt rack back & forward + brief capacitor ready hum (0.82s)
    c3 = modal_bank(int(SR * 0.10), [1150, 2400, 4100], [0.022, 0.018, 0.012], [0.65, 0.5, 0.3], rng)
    place(buf, c3, 0.82, 0.75)
    c4 = modal_bank(int(SR * 0.12), [980, 2150, 3700, 5600], [0.03, 0.024, 0.016, 0.01], [0.75, 0.6, 0.4, 0.25], rng)
    place(buf, c4, 0.94, 0.9)
    # Capacitor subtle charge whoosh
    ch_n = int(SR * 0.26)
    t_ch = np.arange(ch_n) / SR
    ch_nz = pink_noise(ch_n, rng)
    ch = ola_swept_bpf(ch_nz, 450 + 1400 * (t_ch / 0.26), q=5.0) * np.sin(t_ch / 0.26 * math.pi)
    place(buf, to_stereo(ch, 0.1), 0.95, 0.32)
    buf = conv_reverb(buf, rt60=0.22, predelay_ms=4.0, damp_hz=4500, wet=0.14, seed=1051)
    return master_and_save("SFX_DC_Rifle_Reload_01", buf, target_rms_db=-17.0, tight_onset=True)


def gen_dc_hitmarker_hit():
    rng = make_rng(106)
    n = int(SR * 0.11)
    t = np.arange(n) / SR
    buf = np.zeros((n, 2))
    # Ultra-crisp Battlefield-style carbon/wood tick
    snap = fft_filter(rng.standard_normal(n), 1400, 7200, order=2.5) * np.exp(-t / 0.007)
    buf += to_stereo(snap, 0.0) * 0.9
    tick = modal_bank(n, [1650, 3150, 4900], [0.016, 0.012, 0.008], [0.75, 0.55, 0.28], rng, stereo_spread=0.1)
    buf += tick * 0.85
    return master_and_save("SFX_DC_HitMarker_Hit_01", buf, target_rms_db=-16.0, tight_onset=True)


def gen_dc_hitmarker_crit():
    rng = make_rng(107)
    n = int(SR * 0.17)
    t = np.arange(n) / SR
    buf = np.zeros((n, 2))
    # Armor-piercing crunch + bright metallic ping
    crunch = fft_filter(rng.standard_normal(n), 1200, 9200, order=2.5) * np.exp(-t / 0.012)
    buf += to_stereo(soft_clip(crunch * 1.8, 1.8), 0.0) * 0.85
    ping = modal_bank(n, [1950, 3280, 4850, 6400], [0.045, 0.038, 0.025, 0.016], [0.75, 0.65, 0.42, 0.22], rng, stereo_spread=0.2)
    buf += ping * 0.85
    place(buf, sub_punch(int(SR * 0.07), 220, 90, 0.01, 0.025, drive=1.4), 0.0, 0.55)
    return master_and_save("SFX_DC_HitMarker_Crit_01", buf, target_rms_db=-15.5, tight_onset=True)


def gen_dc_hitmarker_kill():
    rng = make_rng(108)
    n = int(SR * 0.28)
    t = np.arange(n) / SR
    buf = np.zeros((n, 2))
    # Punchy thump + sharp snap + warm 2-note fifth confirm
    buf += to_stereo(sub_punch(n, 180, 58, 0.02, 0.065, drive=1.7), 0.0) * 0.85
    snap = fft_filter(rng.standard_normal(n), 1500, 8200) * np.exp(-t / 0.010)
    buf += to_stereo(snap, 0.0) * 0.8
    m1 = modal_bank(n, [1174.7, 2349.3, 3524.0], [0.085, 0.055, 0.03], [0.6, 0.35, 0.16], rng, stereo_spread=0.2)
    m2 = modal_bank(int(SR * 0.22), [1760.0, 3520.0], [0.11, 0.06], [0.55, 0.25], rng, stereo_spread=0.25)
    buf += m1 * 0.7
    place(buf, m2, 0.042, 0.7)
    buf = conv_reverb(buf, rt60=0.25, wet=0.14, seed=1081)
    return master_and_save("SFX_DC_HitMarker_Kill_01", buf, target_rms_db=-15.5, tight_onset=True)


def gen_dc_footstep(variant: int):
    rng = make_rng(109 + variant)
    n = int(SR * (0.18 + 0.01 * variant))
    t = np.arange(n) / SR
    buf = np.zeros((n, 2))
    # Boot heel thud
    f_hi = [115, 130, 105][variant - 1]
    buf += to_stereo(sub_punch(n, f_hi, 42, 0.018, 0.045, drive=1.3), 0.0) * 0.75
    # Gritty dirt/gravel scuff
    grit_lo = [650, 850, 580][variant - 1]
    grit_hi = [3400, 4100, 2900][variant - 1]
    grit = fft_filter(pink_noise(n, rng), grit_lo, grit_hi, order=2.0) * np.exp(-t / 0.038)
    buf += to_stereo(grit, (variant - 2) * 0.12) * 0.7
    # Subtle armored gear rattle on toe-off
    if variant == 3:
        clink = modal_bank(int(SR * 0.07), [1600, 2950], [0.02, 0.014], [0.3, 0.2], rng)
        place(buf, clink, 0.035, 0.35)
    return master_and_save(f"SFX_DC_Footstep_0{variant}", buf, target_rms_db=-18.5, tight_onset=True)


def gen_dc_sprint_slide():
    rng = make_rng(112)
    n = int(SR * 0.62)
    t = np.arange(n) / SR
    buf = np.zeros((n, 2))
    # Initial knee-pad impact
    place(buf, sub_punch(int(SR * 0.16), 135, 45, 0.025, 0.06, drive=1.5), 0.0, 0.8)
    # Sweeping gravel/ground slide
    nz = np.column_stack([pink_noise(n, rng), pink_noise(n, rng)])
    f_curve = 1400.0 * np.exp(-t / 0.32) + 320.0
    scrape = ola_swept_bpf(nz, f_curve, q=1.4) * np.exp(-t[:, None] / 0.28)
    buf += scrape * 0.85
    # Gear fabric/armor rustle
    rustle = fft_filter(rng.standard_normal((n, 2)), 2200, 7500) * np.sin(np.clip(t / 0.55, 0, 1) * math.pi)[:, None] * 0.25
    buf += rustle
    return master_and_save("SFX_DC_Sprint_Slide_01", buf, target_rms_db=-17.0, tight_onset=True)


def gen_dc_space_laser():
    rng = make_rng(113)
    n = int(SR * 0.48)
    t = np.arange(n) / SR
    buf = np.zeros((n, 2))
    # Cockpit-muffled punch
    buf += to_stereo(sub_punch(n, 240, 48, 0.03, 0.09, drive=1.9), 0.0) * 0.85
    # Dual-layered swept energy cannon (filtered noise + saturated harmonic pulse, NOT raw sine)
    nz = np.column_stack([pink_noise(n, rng), pink_noise(n, rng)])
    f_curve = 2800.0 * np.exp(-t / 0.085) + 260.0
    beam = ola_swept_bpf(nz, f_curve, q=5.5) * np.exp(-t[:, None] / 0.14)
    # Add rich FM-like harmonic body
    f_inst = 950.0 * np.exp(-t / 0.09) + 145.0
    ph = 2.0 * math.pi * np.cumsum(f_inst) / SR
    body = soft_clip((np.sin(ph) + 0.45 * np.sin(2 * ph + 0.4) + 0.25 * np.sin(3 * ph)) * np.exp(-t / 0.11), drive=2.2)
    body = fft_filter(body, 140, 4800, order=2.0)
    buf += soft_clip(beam * 1.9, 1.8) * 0.72 + to_stereo(body, 0.0) * 0.58
    # Cockpit metallic transient
    cockpit = modal_bank(int(SR * 0.15), [620, 1280, 2450], [0.04, 0.03, 0.02], [0.4, 0.3, 0.2], rng)
    place(buf, cockpit, 0.004, 0.4)
    buf = conv_reverb(buf, rt60=0.35, predelay_ms=5.0, damp_hz=3200, wet=0.20, seed=1131)
    return master_and_save("SFX_DC_Space_Laser_01", buf, target_rms_db=-14.5, tight_onset=True)


def gen_dc_space_thruster_boost():
    rng = make_rng(114)
    n = int(SR * 1.35)
    t = np.arange(n) / SR
    buf = np.zeros((n, 2))
    # Ignition thump
    place(buf, sub_punch(int(SR * 0.45), 150, 36, 0.08, 0.22, drive=1.9), 0.0, 0.9)
    # Roaring wide-band turbine/plasma surge
    nz = np.column_stack([pink_noise(n, rng), pink_noise(n, rng)])
    f_curve = 220.0 + 1850.0 * (1.0 - np.exp(-t / 0.28)) * np.exp(-np.maximum(t - 0.55, 0) / 0.55)
    roar = ola_swept_lpf(nz, f_curve, order=2.5)
    env = (1.0 - np.exp(-t / 0.06)) * np.exp(-np.maximum(t - 0.50, 0) / 0.42)
    buf += soft_clip(roar * env[:, None] * 1.5, 1.7) * 0.85
    # High-energy turbine harmonic whine (warm & filtered, <= 1.8 kHz)
    t_f = 320.0 + 780.0 * (1.0 - np.exp(-t / 0.35)) * np.exp(-np.maximum(t - 0.65, 0) / 0.55)
    ph = 2.0 * math.pi * np.cumsum(t_f) / SR
    turb = fft_filter(soft_clip(np.sin(ph) * 0.5 + np.sin(1.5 * ph) * 0.3, 1.5), 200, 2200) * env
    buf += to_stereo(turb, 0.0) * 0.28
    buf = conv_reverb(buf, rt60=0.45, damp_hz=2800, wet=0.18, seed=1141)
    return master_and_save("SFX_DC_Space_Thruster_Boost_01", buf, target_rms_db=-15.0, tight_onset=True)


def gen_dc_shield_impact():
    rng = make_rng(115)
    n = int(SR * 0.55)
    t = np.arange(n) / SR
    buf = np.zeros((n, 2))
    # Heavy energy-field slap + sub absorption
    buf += to_stereo(sub_punch(n, 165, 44, 0.035, 0.14, drive=1.8), 0.0) * 0.88
    slap = fft_filter(np.column_stack([pink_noise(n, rng), pink_noise(n, rng)]), 500, 5200) * np.exp(-t[:, None] / 0.045)
    buf += soft_clip(slap * 1.7, 1.6) * 0.65
    # Hexagonal energy-grid modal shimmer (chorused detuned cluster)
    modes = [520, 528, 785, 1045, 1570, 2110, 3140]
    decs = [0.22, 0.21, 0.18, 0.15, 0.12, 0.09, 0.06]
    amps = [0.55, 0.50, 0.45, 0.40, 0.30, 0.22, 0.14]
    buf += modal_bank(n, modes, decs, amps, rng, pitch_drop=0.12, stereo_spread=0.6) * 0.72
    buf = conv_reverb(buf, rt60=0.40, damp_hz=4200, wet=0.20, seed=1151)
    return master_and_save("SFX_DC_Shield_Impact_01", buf, target_rms_db=-15.0, tight_onset=True)


def gen_dc_concussion_ring():
    """Subtle low-pass blast thump + brief dampened ear-pressure transient. ZERO high-pitched tinnitus whine!"""
    rng = make_rng(116)
    n = int(SR * 1.40)
    t = np.arange(n) / SR
    buf = np.zeros((n, 2))
    # Deep muffled blast thump
    buf += to_stereo(sub_punch(n, 92, 30, 0.08, 0.34, drive=1.5), 0.0) * 0.95
    # Warm low-passed air-pressure whoosh (strictly <= 550 Hz!)
    nz = np.column_stack([pink_noise(n, rng), pink_noise(n, rng)])
    f_curve = 480.0 * np.exp(-t / 0.22) + 110.0 + 260.0 * (1.0 - np.exp(-np.maximum(t - 0.65, 0) / 0.45))
    pressure = ola_swept_lpf(nz, f_curve, order=3.5)
    env = (1.0 - np.exp(-t / 0.02)) * np.exp(-t / 0.58)
    buf += pressure * env[:, None] * 0.75
    # Subtle warm low-mid resonance (210 Hz, softly damped, zero high frequencies)
    warm = modal_bank(n, [145, 218], [0.45, 0.32], [0.35, 0.22], rng, stereo_spread=0.25)
    buf += warm * 0.45
    # Strict lowpass ceiling at 950 Hz so zero piercing whine can ever exist
    buf = fft_filter(buf, f_low=24.0, f_high=950.0, order=4.0)
    return master_and_save("SFX_DC_Concussion_Ring_01", buf, target_rms_db=-16.0, tight_onset=True)


# ==============================================================================
# PACK B — v46 Demolition & Rapier3D Physics Destruction
# ==============================================================================

def gen_demo_c4_plant():
    rng = make_rng(201)
    n = int(SR * 0.56)
    buf = np.zeros((n, 2))
    # Heavy magnetic clamp thud + metallic chassis clunk
    place(buf, sub_punch(int(SR * 0.18), 145, 42, 0.025, 0.07, drive=1.8), 0.0, 0.95)
    clunk = modal_bank(int(SR * 0.16), [380, 740, 1480, 2650], [0.045, 0.035, 0.025, 0.015], [0.7, 0.55, 0.4, 0.25], rng)
    place(buf, clunk, 0.002, 0.8)
    # Dual-pulse arming confirmation chirp at 0.22s & 0.31s (soft filtered modal blip)
    b1 = modal_bank(int(SR * 0.08), [1180, 2360], [0.032, 0.018], [0.55, 0.22], rng, stereo_spread=0.1)
    b2 = modal_bank(int(SR * 0.10), [1580, 3160], [0.045, 0.022], [0.60, 0.25], rng, stereo_spread=0.1)
    place(buf, b1, 0.22, 0.65)
    place(buf, b2, 0.31, 0.72)
    buf = conv_reverb(buf, rt60=0.25, wet=0.14, seed=2011)
    return master_and_save("SFX_Demo_C4_Plant_01", buf, target_rms_db=-16.0, tight_onset=True)


def gen_demo_c4_beep():
    rng = make_rng(202)
    n = int(SR * 0.14)
    t = np.arange(n) / SR
    # Tactical telemetry pulse: warm filtered modal blip around 1.42 kHz + soft transient tick
    beep = modal_bank(n, [1420, 2840], [0.042, 0.018], [0.75, 0.22], rng, stereo_spread=0.08)
    tick = fft_filter(rng.standard_normal(n), 1800, 5500) * np.exp(-t / 0.005)
    buf = beep * 0.85 + to_stereo(tick, 0.0) * 0.35
    return master_and_save("SFX_Demo_C4_Beep_01", buf, target_rms_db=-16.5, tight_onset=True)


def gen_demo_c4_detonate():
    rng = make_rng(203)
    n = int(SR * 2.40)
    t = np.arange(n) / SR
    buf = np.zeros((n, 2))
    # 1. Razor-sharp shockwave crack
    crack = fft_filter(rng.standard_normal((n, 2)), 700, 11000) * np.exp(-t[:, None] / 0.016)
    buf += soft_clip(crack * 2.4, 2.2) * 0.95
    # 2. Chest-rattling sub boom
    buf += to_stereo(sub_punch(n, 145, 26, 0.09, 0.52, drive=2.2), 0.0) * 1.05
    # 3. Roaring fireball mid-low blast wave
    nz = np.column_stack([pink_noise(n, rng), pink_noise(n, rng)])
    f_curve = 3200.0 * np.exp(-t / 0.18) + 190.0
    blast = ola_swept_lpf(nz, f_curve, order=2.5) * np.exp(-t[:, None] / 0.55)
    buf += soft_clip(blast * 1.8, 1.9) * 0.9
    # 4. Cascading stereo debris/shrapnel scatter (0.12s - 1.5s)
    for i in range(18):
        off = 0.09 + rng.uniform(0.0, 1.25)
        dn = int(SR * 0.18)
        f0 = rng.uniform(320, 2200)
        deb = modal_bank(dn, [f0, f0 * 1.63, f0 * 2.31], [0.035, 0.025, 0.015], [0.45, 0.3, 0.18], rng, stereo_spread=0.8)
        place(buf, deb, off, rng.uniform(0.18, 0.42) * math.exp(-off * 0.7))
    buf = conv_reverb(buf, rt60=1.25, predelay_ms=14.0, damp_hz=2800, wet=0.30, seed=2031)
    return master_and_save("SFX_Demo_C4_Detonate_01", buf, target_rms_db=-14.0, tight_onset=True)


def gen_destruct_groan():
    rng = make_rng(204)
    n = int(SR * 1.65)
    t = np.arange(n) / SR
    buf = np.zeros((n, 2))
    # Bowed/twisting steel structural failure: dense low-mid modes with slow downward bend + AM creak
    nz = np.column_stack([pink_noise(n, rng), pink_noise(n, rng)])
    creak_mod = 0.55 + 0.45 * np.sin(2.0 * math.pi * (6.5 * t + 3.0 * t ** 2))
    f_curve = 420.0 * np.exp(-t / 1.1) + 110.0
    groan_nz = ola_swept_bpf(nz, f_curve, q=4.5) * creak_mod[:, None]
    env = (1.0 - np.exp(-t / 0.12)) * np.exp(-np.maximum(t - 0.8, 0) / 0.45)
    buf += soft_clip(groan_nz * env[:, None] * 2.0, 1.8) * 0.75
    # Metallic modal stress whine (low-mid)
    modes = [138, 211, 319, 467, 682, 915]
    decs = [0.9, 0.8, 0.65, 0.5, 0.35, 0.25]
    amps = [0.55, 0.5, 0.42, 0.32, 0.22, 0.14]
    m = modal_bank(n, modes, decs, amps, rng, pitch_drop=0.22, stereo_spread=0.55, attack_ms=80.0)
    buf += m * creak_mod[:, None] * 0.65
    # Concrete stress cracks
    for off in [0.22, 0.58, 0.96, 1.18]:
        cn = int(SR * 0.09)
        tc = np.arange(cn) / SR
        cr = fft_filter(rng.standard_normal(cn), 600, 4800) * np.exp(-tc / 0.015)
        place(buf, to_stereo(cr, rng.uniform(-0.6, 0.6)), off, rng.uniform(0.35, 0.65))
    buf = conv_reverb(buf, rt60=0.75, damp_hz=2600, wet=0.25, seed=2041)
    return master_and_save("SFX_Destruct_Groan_01", buf, target_rms_db=-16.0, tight_onset=False)


def gen_destruct_collapse():
    rng = make_rng(205)
    n = int(SR * 2.60)
    t = np.arange(n) / SR
    buf = np.zeros((n, 2))
    # Deep seismic sub rumble
    nz = np.column_stack([pink_noise(n, rng), pink_noise(n, rng)])
    rumble = fft_filter(nz, 28, 240, order=2.5) * (1.0 - np.exp(-t[:, None] / 0.08)) * np.exp(-np.maximum(t[:, None] - 0.8, 0) / 0.85)
    buf += soft_clip(rumble * 2.2, 1.7) * 0.95
    # Multi-wave cascading masonry/steel collapses
    for off, g in [(0.0, 0.95), (0.28, 0.85), (0.62, 0.78), (0.98, 0.65), (1.35, 0.45)]:
        place(buf, sub_punch(int(SR * 0.45), 110, 30, 0.08, 0.25, drive=1.8), off, g * 0.8)
        wn = int(SR * 0.55)
        tw = np.arange(wn) / SR
        w_nz = fft_filter(np.column_stack([pink_noise(wn, rng), pink_noise(wn, rng)]), 140, 2600) * np.exp(-tw[:, None] / 0.16)
        place(buf, w_nz, off, g * 0.65)
    # Cascading rubble chunks
    for i in range(28):
        off = rng.uniform(0.05, 1.95)
        dn = int(SR * 0.16)
        f0 = rng.uniform(220, 1600)
        deb = modal_bank(dn, [f0, f0 * 1.48, f0 * 2.15], [0.03, 0.02, 0.012], [0.45, 0.3, 0.18], rng, stereo_spread=0.85)
        place(buf, deb, off, rng.uniform(0.15, 0.38) * math.exp(-off * 0.45))
    buf = conv_reverb(buf, rt60=1.15, predelay_ms=12.0, damp_hz=2400, wet=0.28, seed=2051)
    return master_and_save("SFX_Destruct_Collapse_01", buf, target_rms_db=-14.5, tight_onset=True)


def gen_debris_stone(variant: int):
    rng = make_rng(206 + variant)
    n = int(SR * (0.32 if variant == 1 else 0.26))
    t = np.arange(n) / SR
    buf = np.zeros((n, 2))
    # Dry stone/concrete thud
    f_hi = 175 if variant == 1 else 240
    buf += to_stereo(sub_punch(n, f_hi, 58 if variant == 1 else 82, 0.015, 0.045, drive=1.5), 0.0) * 0.8
    # Dry rocky modal modes
    modes = [240, 410, 690, 1120, 1780] if variant == 1 else [360, 610, 980, 1580, 2450]
    decs = [0.042, 0.032, 0.024, 0.016, 0.010]
    amps = [0.7, 0.55, 0.42, 0.28, 0.16]
    buf += modal_bank(n, modes, decs, amps, rng, stereo_spread=0.35) * 0.85
    # Gravel scatter
    grit = fft_filter(pink_noise(n, rng), 800, 4500) * np.exp(-t / 0.045)
    buf += to_stereo(grit, 0.1 if variant == 1 else -0.1) * 0.55
    # Secondary small bounce
    b_off = 0.11 if variant == 1 else 0.085
    b_sig = modal_bank(int(SR * 0.10), [m * 1.15 for m in modes], [d * 0.7 for d in decs], [a * 0.4 for a in amps], rng)
    place(buf, b_sig, b_off, 0.5)
    buf = conv_reverb(buf, rt60=0.28, damp_hz=3200, wet=0.15, seed=2060 + variant)
    return master_and_save(f"SFX_Debris_Stone_0{variant}", buf, target_rms_db=-16.0, tight_onset=True)


def gen_debris_metal(variant: int):
    rng = make_rng(208 + variant)
    n = int(SR * (0.55 if variant == 1 else 0.42))
    t = np.arange(n) / SR
    buf = np.zeros((n, 2))
    # Impact transient
    snap = fft_filter(rng.standard_normal(n), 900, 7200) * np.exp(-t / 0.010)
    buf += to_stereo(snap, 0.0) * 0.7
    buf += to_stereo(sub_punch(n, 210 if variant == 1 else 280, 70, 0.015, 0.05, drive=1.5), 0.0) * 0.65
    # Inharmonic metallic hull/girder modes
    if variant == 1:
        modes = [248, 412, 687, 1043, 1590, 2240, 3120]
        decs = [0.28, 0.24, 0.19, 0.15, 0.11, 0.08, 0.05]
    else:
        modes = [420, 735, 1180, 1840, 2690, 3750, 4850]
        decs = [0.20, 0.17, 0.14, 0.10, 0.07, 0.05, 0.035]
    amps = [0.65, 0.58, 0.50, 0.40, 0.30, 0.20, 0.12]
    buf += modal_bank(n, modes, decs, amps, rng, stereo_spread=0.45) * 0.85
    # Quick secondary metallic clatter
    place(buf, modal_bank(int(SR * 0.18), [m * 1.07 for m in modes], [d * 0.6 for d in decs], [a * 0.35 for a in amps], rng), 0.13 if variant == 1 else 0.095, 0.55)
    buf = conv_reverb(buf, rt60=0.38, damp_hz=4200, wet=0.18, seed=2080 + variant)
    return master_and_save(f"SFX_Debris_Metal_0{variant}", buf, target_rms_db=-16.0, tight_onset=True)


def gen_debris_crystal(variant: int):
    rng = make_rng(210 + variant)
    n = int(SR * (0.58 if variant == 1 else 0.46))
    t = np.arange(n) / SR
    buf = np.zeros((n, 2))
    # Crisp shatter transient
    crackle = fft_filter(rng.standard_normal((n, 2)), 2200, 10500) * np.exp(-t[:, None] / 0.022)
    buf += crackle * 0.65
    # Sparkling high-Q alien crystal modal cluster (tamed <= 7.5 kHz so crisp, never piercing)
    base_modes = [1380, 1920, 2540, 3290, 4180, 5350, 6650] if variant == 1 else [1650, 2280, 3050, 3920, 4950, 6100]
    decs = [0.24, 0.20, 0.17, 0.14, 0.10, 0.075, 0.05][:len(base_modes)]
    amps = [0.55, 0.50, 0.42, 0.35, 0.26, 0.18, 0.12][:len(base_modes)]
    buf += modal_bank(n, base_modes, decs, amps, rng, stereo_spread=0.65) * 0.78
    # Cascading shard tinkles
    for i in range(6):
        off = 0.04 + i * (0.048 if variant == 1 else 0.038) + rng.uniform(0, 0.015)
        f0 = rng.uniform(1800, 5200)
        sh = modal_bank(int(SR * 0.15), [f0, f0 * 1.42], [0.07, 0.045], [0.32, 0.18], rng, stereo_spread=0.8)
        place(buf, sh, off, 0.55 * math.exp(-i * 0.22))
    buf = conv_reverb(buf, rt60=0.45, damp_hz=6000, wet=0.22, seed=2100 + variant)
    return master_and_save(f"SFX_Debris_Crystal_0{variant}", buf, target_rms_db=-16.5, tight_onset=True)


# ==============================================================================
# PACK C — v47 Living Faction Sandbox, Science & Evolution
# ==============================================================================

def gen_era_advance():
    rng = make_rng(301)
    n = int(SR * 2.20)
    t = np.arange(n) / SR
    buf = np.zeros((n, 2))
    # Epic generational era progression: warm rising harmonic swell (D2/A2/D3/F#3/A3/E4) + deep taiko impact at 0.52s
    swell_env = (1.0 - np.exp(-t / 0.45)) * np.exp(-np.maximum(t - 0.85, 0) / 0.78)
    chord = [73.42, 110.0, 146.83, 220.0, 293.66, 369.99, 440.0, 659.25]
    pad = np.zeros((n, 2))
    for i, f in enumerate(chord):
        # Rich detuned pair with warm odd/even harmonics
        for det in (-0.003, 0.003):
            ph = 2.0 * math.pi * f * (1.0 + det) * t + rng.uniform(0, 6.28)
            sig = np.sin(ph) + 0.35 * np.sin(2 * ph) + 0.15 * np.sin(3 * ph)
            pad += to_stereo(sig, ((i % 2) * 2 - 1) * 0.45) * (0.35 / (1.0 + i * 0.25))
    f_curve = 350.0 + 3200.0 * np.exp(-((t - 0.62) / 0.45) ** 2)
    buf += ola_swept_lpf(soft_clip(pad, 1.4), f_curve, order=2.5) * swell_env[:, None] * 0.75
    # Deep epic taiko / cinematic boom at 0.52s
    place(buf, sub_punch(int(SR * 0.85), 115, 34, 0.09, 0.38, drive=1.8), 0.52, 0.95)
    # Shimmering bell-like crest at 0.54s
    crest = modal_bank(int(SR * 1.4), [587.33, 880.0, 1174.66, 1760.0], [0.75, 0.60, 0.45, 0.30], [0.45, 0.38, 0.28, 0.16], rng, stereo_spread=0.6)
    place(buf, crest, 0.54, 0.65)
    buf = conv_reverb(buf, rt60=1.25, predelay_ms=15.0, damp_hz=4500, wet=0.32, seed=3011)
    return master_and_save("SFX_Era_Advance_01", buf, target_rms_db=-15.5, tight_onset=False)


def gen_trade_convoy_deal():
    rng = make_rng(302)
    n = int(SR * 0.78)
    buf = np.zeros((n, 2))
    # Crisp ledger/credit lock click
    clk = modal_bank(int(SR * 0.07), [1400, 2900], [0.018, 0.012], [0.5, 0.3], rng)
    place(buf, clk, 0.002, 0.55)
    # Warm ascending 3-note marimba/bell payout arpeggio (A4 -> C#5 -> E5 -> A5)
    notes = [(0.02, 440.0), (0.11, 554.37), (0.20, 659.25), (0.30, 880.0)]
    for off, f in notes:
        nt = modal_bank(int(SR * 0.45), [f, f * 2.0, f * 3.0], [0.22, 0.11, 0.05], [0.65, 0.28, 0.10], rng, stereo_spread=0.35)
        place(buf, nt, off, 0.75)
    buf = conv_reverb(buf, rt60=0.45, damp_hz=5200, wet=0.22, seed=3021)
    return master_and_save("SFX_Trade_Convoy_Deal_01", buf, target_rms_db=-16.5, tight_onset=True)


def gen_raid_vault_breach():
    rng = make_rng(303)
    n = int(SR * 1.48)
    t = np.arange(n) / SR
    buf = np.zeros((n, 2))
    # 1. Heavy pneumatic bolt snap + breach blast
    place(buf, sub_punch(int(SR * 0.55), 140, 32, 0.06, 0.24, drive=2.0), 0.0, 0.95)
    crack = fft_filter(rng.standard_normal((n, 2)), 450, 6500) * np.exp(-t[:, None] / 0.055)
    buf += soft_clip(crack * 2.0, 1.8) * 0.8
    bolt = modal_bank(int(SR * 0.30), [310, 620, 1180, 2100], [0.12, 0.09, 0.06, 0.03], [0.65, 0.5, 0.35, 0.2], rng)
    place(buf, bolt, 0.004, 0.7)
    # 2. Two warm brassy vault klaxon pulses at 0.34s & 0.82s (filtered low-mid horn, never shrill)
    for off in (0.34, 0.82):
        kn = int(SR * 0.36)
        tk = np.arange(kn) / SR
        env = np.sin(tk / 0.36 * math.pi) ** 0.5
        f_k = 235.0 - 28.0 * (tk / 0.36)
        ph = 2.0 * math.pi * np.cumsum(f_k) / SR
        horn = soft_clip(np.sin(ph) + 0.55 * np.sin(2 * ph) + 0.35 * np.sin(3 * ph) + 0.2 * np.sin(4 * ph), 1.8)
        horn = fft_filter(horn, 120, 1650, order=2.5) * env
        place(buf, to_stereo(horn, 0.0), off, 0.65)
    buf = conv_reverb(buf, rt60=0.75, damp_hz=2800, wet=0.25, seed=3031)
    return master_and_save("SFX_Raid_Vault_Breach_01", buf, target_rms_db=-15.0, tight_onset=True)


def gen_raid_extract_countdown():
    rng = make_rng(304)
    n = int(SR * 0.65)
    buf = np.zeros((n, 2))
    # Urgent extraction beacon pulse: sub-heartbeat thump + sonar tactical ping + subtle telemetry chirp
    place(buf, sub_punch(int(SR * 0.25), 115, 42, 0.03, 0.11, drive=1.5), 0.0, 0.85)
    ping = modal_bank(int(SR * 0.55), [987.77, 1975.53, 2963.3], [0.26, 0.12, 0.05], [0.65, 0.28, 0.10], rng, stereo_spread=0.25)
    place(buf, ping, 0.005, 0.78)
    # Soft secondary double-pulse heartbeat
    place(buf, sub_punch(int(SR * 0.18), 95, 40, 0.025, 0.08, drive=1.3), 0.18, 0.55)
    buf = conv_reverb(buf, rt60=0.45, damp_hz=3800, wet=0.20, seed=3041)
    return master_and_save("SFX_Raid_Extract_Countdown_01", buf, target_rms_db=-16.0, tight_onset=True)


def gen_raid_vip_abduct():
    rng = make_rng(305)
    n = int(SR * 1.32)
    t = np.arange(n) / SR
    buf = np.zeros((n, 2))
    # Dramatic hostage capture alert: encrypted comms click + tense descending minor-2nd brass sting + sub-drop
    clk = modal_bank(int(SR * 0.08), [1600, 3200], [0.02, 0.014], [0.55, 0.3], rng)
    place(buf, clk, 0.002, 0.65)
    place(buf, sub_punch(int(SR * 0.85), 120, 30, 0.14, 0.45, drive=1.9), 0.04, 0.92)
    # Tense brassy sting (Eb3 -> D3 minor second)
    for off, f0, dur in [(0.04, 155.56, 0.48), (0.38, 146.83, 0.78)]:
        sn = int(SR * dur)
        ts = np.arange(sn) / SR
        env = (1.0 - np.exp(-ts / 0.02)) * np.exp(-ts / (dur * 0.45))
        ph = 2.0 * math.pi * f0 * ts
        br = soft_clip(np.sin(ph) + 0.6 * np.sin(2 * ph) + 0.4 * np.sin(3 * ph) + 0.25 * np.sin(4 * ph), 1.9)
        br = fft_filter(br, 90, 2100, order=2.5) * env
        place(buf, to_stereo(br, -0.15 if off < 0.2 else 0.15), off, 0.72)
    buf = conv_reverb(buf, rt60=0.85, damp_hz=3000, wet=0.28, seed=3051)
    return master_and_save("SFX_Raid_VIP_Abduct_01", buf, target_rms_db=-15.5, tight_onset=True)


def gen_sci_standard_unlock():
    rng = make_rng(306)
    n = int(SR * 0.98)
    t = np.arange(n) / SR
    buf = np.zeros((n, 2))
    # Airy holographic whoosh
    nz = np.column_stack([pink_noise(n, rng), pink_noise(n, rng)])
    f_curve = 600.0 + 2600.0 * (1.0 - np.exp(-t / 0.22))
    air = ola_swept_bpf(nz, f_curve, q=2.2) * np.exp(-t[:, None] / 0.30)
    buf += air * 0.38
    # Pristine futuristic major-9th crystalline chord (C5, E5, G5, B5, D6)
    notes = [(0.01, 523.25), (0.07, 659.25), (0.14, 783.99), (0.22, 987.77), (0.30, 1174.66)]
    for off, f in notes:
        bell = modal_bank(int(SR * 0.65), [f, f * 2.0, f * 3.0], [0.32, 0.15, 0.07], [0.55, 0.22, 0.08], rng, stereo_spread=0.5)
        place(buf, bell, off, 0.72)
    buf = conv_reverb(buf, rt60=0.70, damp_hz=5800, wet=0.28, seed=3061)
    return master_and_save("SFX_Sci_Standard_Unlock_01", buf, target_rms_db=-16.5, tight_onset=True)


def gen_sci_fringe_lockin():
    rng = make_rng(307)
    n = int(SR * 1.75)
    t = np.arange(n) / SR
    buf = np.zeros((n, 2))
    # 1. Heavy hydraulic containment seal slam
    place(buf, sub_punch(int(SR * 0.35), 160, 42, 0.03, 0.12, drive=1.9), 0.0, 0.9)
    seal = modal_bank(int(SR * 0.28), [280, 590, 1120, 2150], [0.10, 0.07, 0.045, 0.025], [0.7, 0.55, 0.38, 0.22], rng)
    place(buf, seal, 0.004, 0.8)
    # 2. Ominous irreversible sub-bass drop (0.18s)
    place(buf, sub_punch(int(SR * 1.35), 88, 27, 0.28, 0.72, drive=2.1), 0.18, 1.0)
    # 3. Dark tritone resonant hum (D2 + G#2 + D3 + Ab3) with dark sweeping filter
    hum = np.zeros((n, 2))
    for i, f in enumerate([73.42, 103.83, 146.83, 207.65, 293.66]):
        ph = 2.0 * math.pi * f * t + rng.uniform(0, 6.28)
        sig = soft_clip(np.sin(ph) + 0.5 * np.sin(2 * ph) + 0.3 * np.sin(3 * ph), 1.8)
        hum += to_stereo(sig, ((i % 2) * 2 - 1) * 0.5) * (0.35 / (1 + i * 0.2))
    h_env = (1.0 - np.exp(-np.maximum(t - 0.12, 0) / 0.18)) * np.exp(-np.maximum(t - 0.65, 0) / 0.65)
    h_env[t < 0.12] = 0.0
    f_curve = 1400.0 * np.exp(-np.maximum(t - 0.15, 0) / 0.55) + 180.0
    buf += ola_swept_lpf(hum, f_curve, order=3.0) * h_env[:, None] * 0.75
    buf = conv_reverb(buf, rt60=1.35, predelay_ms=14.0, damp_hz=2200, wet=0.34, seed=3071)
    return master_and_save("SFX_Sci_Fringe_LockIn_01", buf, target_rms_db=-15.0, tight_onset=True)


def gen_evo_mutation():
    rng = make_rng(308)
    n = int(SR * 1.65)
    t = np.arange(n) / SR
    buf = np.zeros((n, 2))
    # 1. Visceral organic chitin/squelch grain bursts (0.00 - 0.95s)
    for i in range(14):
        off = i * 0.062 + rng.uniform(0, 0.02)
        gn = int(SR * 0.11)
        tg = np.arange(gn) / SR
        gnz = pink_noise(gn, rng)
        f_g = rng.uniform(450, 1800) * np.exp(-tg / 0.035) + 220
        gr = ola_swept_bpf(gnz, f_g, q=3.8) * np.sin(tg / 0.11 * math.pi)
        place(buf, to_stereo(soft_clip(gr * 1.8, 1.6), rng.uniform(-0.6, 0.6)), off, rng.uniform(0.35, 0.68))
    # 2. Morphing biological formant roar sweep (dual resonant formants)
    nz = np.column_stack([pink_noise(n, rng), pink_noise(n, rng)])
    f1 = 220.0 + 480.0 * np.sin(np.clip(t / 1.4, 0, 1) * math.pi)
    f2 = 750.0 + 950.0 * np.sin(np.clip(t / 1.3, 0, 1) * math.pi)
    roar = ola_swept_bpf(nz, f1, q=4.0) * 0.7 + ola_swept_bpf(nz, f2, q=4.5) * 0.45
    r_env = (1.0 - np.exp(-t / 0.18)) * np.exp(-np.maximum(t - 0.75, 0) / 0.48)
    buf += soft_clip(roar * r_env[:, None] * 1.8, 1.8) * 0.78
    # 3. Apex biological sub-swell at 0.45s
    place(buf, sub_punch(int(SR * 0.95), 110, 34, 0.16, 0.48, drive=1.9), 0.42, 0.92)
    buf = conv_reverb(buf, rt60=0.80, damp_hz=3000, wet=0.25, seed=3081)
    return master_and_save("SFX_Evo_Mutation_01", buf, target_rms_db=-15.0, tight_onset=False)


def gen_event_starfall_meteor():
    rng = make_rng(309)
    n = int(SR * 2.35)
    t = np.arange(n) / SR
    buf = np.zeros((n, 2))
    # 1. Atmospheric entry Doppler whistle/roar (0.00 - 1.05s)
    en = int(SR * 1.15)
    te = np.arange(en) / SR
    nz = np.column_stack([pink_noise(en, rng), pink_noise(en, rng)])
    f_entry = 2200.0 * np.exp(-te / 0.48) + 210.0
    entry = ola_swept_bpf(nz, f_entry, q=3.2) * (te[:, None] / 1.15) ** 0.65 * np.exp(-np.maximum(te[:, None] - 0.98, 0) / 0.08)
    place(buf, soft_clip(entry * 1.6, 1.5), 0.0, 0.85)
    # 2. Massive distant meteor impact at 1.02s
    place(buf, sub_punch(int(SR * 1.25), 125, 25, 0.12, 0.62, drive=2.2), 1.02, 1.05)
    in_n = int(SR * 1.30)
    ti = np.arange(in_n) / SR
    inz = np.column_stack([pink_noise(in_n, rng), pink_noise(in_n, rng)])
    imp = ola_swept_lpf(inz, 2400.0 * np.exp(-ti / 0.25) + 140.0, order=2.5) * np.exp(-ti[:, None] / 0.55)
    place(buf, soft_clip(imp * 1.9, 1.8), 1.02, 0.95)
    buf = conv_reverb(buf, rt60=1.35, predelay_ms=18.0, damp_hz=2400, wet=0.32, seed=3091)
    return master_and_save("SFX_Event_Starfall_Meteor_01", buf, target_rms_db=-14.5, tight_onset=False)


def gen_event_ion_storm():
    rng = make_rng(310)
    n = int(SR * 2.10)
    t = np.arange(n) / SR
    buf = np.zeros((n, 2))
    # 1. Wide stereo sweeping electromagnetic interference
    nz = np.column_stack([pink_noise(n, rng), pink_noise(n, rng)])
    f_l = 450.0 + 1850.0 * (0.5 + 0.5 * np.sin(2.0 * math.pi * 0.85 * t))
    f_r = 450.0 + 1850.0 * (0.5 + 0.5 * np.sin(2.0 * math.pi * 0.85 * t + 1.4))
    sw_l = ola_swept_bpf(nz[:, 0], f_l, q=2.8)
    sw_r = ola_swept_bpf(nz[:, 1], f_r, q=2.8)
    env = (1.0 - np.exp(-t / 0.18)) * np.exp(-np.maximum(t - 1.15, 0) / 0.55)
    buf += np.column_stack([sw_l, sw_r]) * env[:, None] * 0.65
    # 2. Low oscillating plasma hum
    hum_f = 68.0 + 12.0 * np.sin(2.0 * math.pi * 2.2 * t)
    ph = 2.0 * math.pi * np.cumsum(hum_f) / SR
    hum = fft_filter(soft_clip(np.sin(ph) + 0.45 * np.sin(2 * ph), 1.6), 35, 420) * env
    buf += to_stereo(hum, 0.0) * 0.55
    # 3. Crisp stereo electric arc crackle bursts
    for i in range(22):
        off = rng.uniform(0.05, 1.85)
        cn = int(SR * 0.045)
        tc = np.arange(cn) / SR
        arc = fft_filter(rng.standard_normal(cn), 2000, 9500) * np.exp(-tc / 0.008)
        place(buf, to_stereo(soft_clip(arc * 2.0, 1.9), rng.uniform(-0.85, 0.85)), off, rng.uniform(0.28, 0.65))
    buf = conv_reverb(buf, rt60=0.65, damp_hz=4500, wet=0.22, seed=3101)
    return master_and_save("SFX_Event_IonStorm_01", buf, target_rms_db=-15.5, tight_onset=False)


def main():
    generators = [
        # Pack A — v45 Direct Control (16)
        gen_dc_dive_whoosh,
        gen_dc_snapback,
        lambda: gen_dc_rifle_fire(1),
        lambda: gen_dc_rifle_fire(2),
        gen_dc_rifle_reload,
        gen_dc_hitmarker_hit,
        gen_dc_hitmarker_crit,
        gen_dc_hitmarker_kill,
        lambda: gen_dc_footstep(1),
        lambda: gen_dc_footstep(2),
        lambda: gen_dc_footstep(3),
        gen_dc_sprint_slide,
        gen_dc_space_laser,
        gen_dc_space_thruster_boost,
        gen_dc_shield_impact,
        gen_dc_concussion_ring,
        # Pack B — v46 Demolition & Rapier3D Destruction (11)
        gen_demo_c4_plant,
        gen_demo_c4_beep,
        gen_demo_c4_detonate,
        gen_destruct_groan,
        gen_destruct_collapse,
        lambda: gen_debris_stone(1),
        lambda: gen_debris_stone(2),
        lambda: gen_debris_metal(1),
        lambda: gen_debris_metal(2),
        lambda: gen_debris_crystal(1),
        lambda: gen_debris_crystal(2),
        # Pack C — v47 Living Faction Sandbox, Science & Evolution (10)
        gen_era_advance,
        gen_trade_convoy_deal,
        gen_raid_vault_breach,
        gen_raid_extract_countdown,
        gen_raid_vip_abduct,
        gen_sci_standard_unlock,
        gen_sci_fringe_lockin,
        gen_evo_mutation,
        gen_event_starfall_meteor,
        gen_event_ion_storm,
    ]
    results = []
    for g in generators:
        r = g()
        results.append(r)
        print(f"OK  {r['name']:34s}  dur={r['dur']:5.3f}s  wav_peak={r['wav_peak_db']:6.2f} dBFS")
    print(f"\nGenerated {len(results)} WAV files in {OUT_WAV_DIR}")


if __name__ == "__main__":
    main()
