#!/usr/bin/env python3
"""
Encode all 37 Starfall v45-v47 WAVs to 48 kHz .ogg (libvorbis) + .m4a (AAC),
verify decoded true peak <= -1.0 dBTP, sample rate == 48000, duration > 0, non-silent,
write ASSET_METRICS.md + asset_metrics.json, and build Starfall_v45_v47_Audio_Preview.mp3
+ PREVIEW_TRACKLIST.md.
"""

import json
import math
import os
import re
import subprocess
import wave
import numpy as np

BASE = "/workspace/audio_sprint_v45_v47"
WAV_DIR = os.path.join(BASE, "wav")
SFX_DIR = os.path.join(BASE, "sfx")
os.makedirs(SFX_DIR, exist_ok=True)

PACKS = [
    ("Pack A — v45 Direct Control (Ground & Orbital Space)", [
        ("SFX_DC_Dive_Whoosh_01", "Aerial RTS -> 1st/3rd-person transition swoosh", False),
        ("SFX_DC_SnapBack_01", "Return to aerial RTS view", True),
        ("SFX_DC_Rifle_Fire_01", "Punchy sci-fi ballistic/plasma fire #1", True),
        ("SFX_DC_Rifle_Fire_02", "Punchy sci-fi ballistic/plasma fire #2", True),
        ("SFX_DC_Rifle_Reload_01", "Tactile mag-out, mag-in, bolt/charge click", True),
        ("SFX_DC_HitMarker_Hit_01", "Crisp Battlefield-style hit tick", True),
        ("SFX_DC_HitMarker_Crit_01", "Armor-piercing crit crunch + ping", True),
        ("SFX_DC_HitMarker_Kill_01", "Kill confirmation thump + resonance", True),
        ("SFX_DC_Footstep_01", "Armored boot footstep #1", True),
        ("SFX_DC_Footstep_02", "Armored boot footstep #2", True),
        ("SFX_DC_Footstep_03", "Armored boot footstep #3", True),
        ("SFX_DC_Sprint_Slide_01", "Tactical sprint slide + gear rustle", True),
        ("SFX_DC_Space_Laser_01", "Starfighter cockpit laser cannon", True),
        ("SFX_DC_Space_Thruster_Boost_01", "Cockpit afterburner thruster surge", True),
        ("SFX_DC_Shield_Impact_01", "Directional incoming shield hit", True),
        ("SFX_DC_Concussion_Ring_01", "Muffled low-pass blast thump (no tinnitus whine)", True),
    ]),
    ("Pack B — v46 Demolition & Rapier3D Physics Destruction", [
        ("SFX_Demo_C4_Plant_01", "Heavy magnetic thud + arming chirp", True),
        ("SFX_Demo_C4_Beep_01", "Short urgent countdown pip", True),
        ("SFX_Demo_C4_Detonate_01", "Massive layered sub-boom + crack + debris scatter", True),
        ("SFX_Destruct_Groan_01", "Twisting metal/stone structural failure groan", False),
        ("SFX_Destruct_Collapse_01", "Heavy building collapse rumble + cascading rubble", True),
        ("SFX_Debris_Stone_01", "Impulse-scaled stone/concrete chunk hit #1", True),
        ("SFX_Debris_Stone_02", "Impulse-scaled stone/concrete chunk hit #2", True),
        ("SFX_Debris_Metal_01", "Impulse-scaled hull/girder clang #1", True),
        ("SFX_Debris_Metal_02", "Impulse-scaled hull/girder clang #2", True),
        ("SFX_Debris_Crystal_01", "Alien energy/crystal shatter #1", True),
        ("SFX_Debris_Crystal_02", "Alien energy/crystal shatter #2", True),
    ]),
    ("Pack C — v47 Living Faction Sandbox, Science & Evolution", [
        ("SFX_Era_Advance_01", "Epic generational era progression swell + impact", False),
        ("SFX_Trade_Convoy_Deal_01", "Satisfying trade payout / pact chime", True),
        ("SFX_Raid_Vault_Breach_01", "Heavy vault alarm + breach blast", True),
        ("SFX_Raid_Extract_Countdown_01", "Urgent extraction beacon pulse", True),
        ("SFX_Raid_VIP_Abduct_01", "Dramatic hostage capture alert", True),
        ("SFX_Sci_Standard_Unlock_01", "Clean futuristic research completion chime", True),
        ("SFX_Sci_Fringe_LockIn_01", "High-tension irreversible sacrifice lock-in + sub-drop", True),
        ("SFX_Evo_Mutation_01", "Visceral biological evolution surge + chitin/roar morph", False),
        ("SFX_Event_Starfall_Meteor_01", "Atmospheric entry shriek + distant meteor impact", False),
        ("SFX_Event_IonStorm_01", "Crackling electromagnetic interference sweep", False),
    ]),
]

def run(cmd):
    return subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)

def encode_file(wav_path: str, out_path: str, fmt: str, extra_db: float = 0.0):
    af = f"volume={extra_db:.2f}dB" if abs(extra_db) > 0.01 else None
    cmd = ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-i", wav_path]
    if af:
        cmd += ["-af", af]
    cmd += ["-ar", "48000", "-ac", "2"]
    if fmt == "ogg":
        cmd += ["-c:a", "libvorbis", "-q:a", "6"]
    elif fmt == "m4a":
        cmd += ["-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart"]
    cmd.append(out_path)
    res = run(cmd)
    if res.returncode != 0:
        raise RuntimeError(f"Encode failed for {out_path}: {res.stderr}")

def probe_and_measure(path: str):
    pr = run([
        "ffprobe", "-v", "error", "-select_streams", "a:0",
        "-show_entries", "stream=sample_rate,channels,codec_name:format=duration,size",
        "-of", "json", path
    ])
    info = json.loads(pr.stdout)
    st = info["streams"][0]
    fm = info["format"]
    sr = int(st["sample_rate"])
    ch = int(st["channels"])
    dur = float(fm["duration"])
    size = int(fm["size"])

    eb = run([
        "ffmpeg", "-hide_banner", "-i", path,
        "-af", "ebur128=peak=true", "-f", "null", "-"
    ])
    m_tp = re.findall(r"Peak:\s+([-\d.]+)\s+dBFS", eb.stderr)
    true_peak_db = float(m_tp[-1]) if m_tp else None
    m_lufs = re.findall(r"I:\s+([-\d.]+)\s+LUFS", eb.stderr)
    lufs = float(m_lufs[-1]) if m_lufs else None

    raw = subprocess.run([
        "ffmpeg", "-hide_banner", "-loglevel", "error",
        "-i", path, "-f", "f32le", "-ac", "2", "-ar", "48000", "-"
    ], stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    samples = np.frombuffer(raw.stdout, dtype=np.float32).reshape(-1, 2)
    has_nan = bool(np.isnan(samples).any() or np.isinf(samples).any())
    env = np.max(np.abs(samples), axis=1)
    peak_lin = float(np.max(env)) if len(env) else 0.0
    rms_lin = float(np.sqrt(np.mean(samples ** 2))) if len(samples) else 0.0
    rms_db = round(20.0 * math.log10(max(rms_lin, 1e-12)), 2)
    onset_ms = 0.0
    if peak_lin > 1e-5:
        idx = np.where(env >= peak_lin * 0.05)[0]
        if len(idx) > 0:
            onset_ms = round(float(idx[0]) / 48.0, 2)
    if true_peak_db is None:
        true_peak_db = round(20.0 * math.log10(max(peak_lin, 1e-12)), 2)

    return {
        "sample_rate": sr,
        "channels": ch,
        "duration_s": round(dur, 3),
        "bytes": size,
        "true_peak_dbtp": round(true_peak_db, 2),
        "lufs": round(lufs, 2) if lufs is not None else None,
        "rms_db": rms_db,
        "onset_ms": onset_ms,
        "has_nan": has_nan,
        "silent": peak_lin < 1e-4,
    }

def fmt_ts(sec: float) -> str:
    m = int(sec // 60)
    s = sec - m * 60
    return f"{m:02d}:{s:04.1f}"

def main():
    all_metrics = []
    pass_count = 0
    fail_count = 0

    for pack_title, items in PACKS:
        for name, desc, tight_onset in items:
            wav_path = os.path.join(WAV_DIR, f"{name}.wav")
            if not os.path.exists(wav_path):
                raise FileNotFoundError(wav_path)

            entry = {"name": name, "pack": pack_title, "description": desc, "tight_onset": tight_onset, "formats": {}}
            for fmt in ("ogg", "m4a"):
                out_path = os.path.join(SFX_DIR, f"{name}.{fmt}")
                encode_file(wav_path, out_path, fmt, extra_db=0.0)
                m = probe_and_measure(out_path)
                if m["true_peak_dbtp"] > -1.05:
                    delta = -1.5 - m["true_peak_dbtp"]
                    encode_file(wav_path, out_path, fmt, extra_db=delta)
                    m = probe_and_measure(out_path)
                ok = (
                    m["sample_rate"] == 48000
                    and m["duration_s"] > 0
                    and m["true_peak_dbtp"] <= -1.0
                    and not m["has_nan"]
                    and not m["silent"]
                )
                m["pass"] = ok
                if ok:
                    pass_count += 1
                else:
                    fail_count += 1
                entry["formats"][fmt] = m
            all_metrics.append(entry)

    json_path = os.path.join(BASE, "asset_metrics.json")
    with open(json_path, "w") as f:
        json.dump({
            "total_cues": len(all_metrics),
            "total_files": pass_count + fail_count,
            "passed": pass_count,
            "failed": fail_count,
            "assets": all_metrics,
        }, f, indent=2)

    bt = chr(96)
    md_lines = [
        "# Starfall RTS — v45/v46/v47 SFX Asset Verification Metrics",
        "",
        f"- **Total Cues:** {len(all_metrics)}",
        f"- **Total Encoded Files ({bt}.ogg{bt} + {bt}.m4a{bt}):** {pass_count + fail_count}",
        f"- **Passed All Checks:** {pass_count}/{pass_count + fail_count} (48 kHz, duration > 0, decoded true peak <= -1.0 dBTP, non-silent, no NaN)",
        f"- **Failed:** {fail_count}",
        "",
        "| Cue | Dur (s) | OGG Peak (dBTP) | M4A Peak (dBTP) | OGG SR | M4A SR | OGG Onset (ms) | Status |",
        "|---|---:|---:|---:|---:|---:|---:|:---:|",
    ]
    for e in all_metrics:
        o = e["formats"]["ogg"]
        a = e["formats"]["m4a"]
        st = "PASS" if (o["pass"] and a["pass"]) else "FAIL"
        md_lines.append(
            f"| {bt}{e['name']}{bt} | {o['duration_s']:.3f} | {o['true_peak_dbtp']:.2f} | {a['true_peak_dbtp']:.2f} | {o['sample_rate']} | {a['sample_rate']} | {o['onset_ms']:.1f} | {st} |"
        )
    with open(os.path.join(BASE, "ASSET_METRICS.md"), "w") as f:
        f.write("\n".join(md_lines) + "\n")

    SR = 48000
    gap_cue = np.zeros((int(SR * 0.65), 2), dtype=np.float32)
    gap_pack = np.zeros((int(SR * 1.35), 2), dtype=np.float32)
    t_div = np.arange(int(SR * 0.25), dtype=np.float32) / SR
    div_tone = (np.sin(2 * math.pi * 392.0 * t_div) * np.exp(-t_div / 0.08) * 0.14).astype(np.float32)
    div_stereo = np.column_stack([div_tone, div_tone])

    chunks = [np.zeros((int(SR * 0.40), 2), dtype=np.float32)]
    cur_t = 0.40
    track_lines = [
        "# Starfall RTS — v45/v46/v47 Audio Preview Reel Tracklist",
        "",
        f"File: {bt}/workspace/audio_sprint_v45_v47/Starfall_v45_v47_Audio_Preview.mp3{bt} (48 kHz, 192 kbps stereo)",
        "Cues are separated by 0.65s clean silence; packs are separated by a soft low chime + 1.35s gap.",
        "",
    ]

    for p_idx, (pack_title, items) in enumerate(PACKS):
        if p_idx > 0:
            chunks.append(gap_pack)
            cur_t += len(gap_pack) / SR
            chunks.append(div_stereo)
            cur_t += len(div_stereo) / SR
            chunks.append(gap_cue)
            cur_t += len(gap_cue) / SR
        track_lines.append(f"## {pack_title}")
        track_lines.append("")
        track_lines.append("| # | Timestamp | Cue | Duration | Description |")
        track_lines.append("|---:|---|---|---:|---|")
        for i_idx, (name, desc, _) in enumerate(items, 1):
            wav_path = os.path.join(WAV_DIR, f"{name}.wav")
            with wave.open(wav_path, "rb") as wf:
                raw = np.frombuffer(wf.readframes(wf.getnframes()), dtype=np.int16).reshape(-1, 2)
                sig = raw.astype(np.float32) / 32768.0
            dur = len(sig) / SR
            track_lines.append(f"| {i_idx} | {bt}{fmt_ts(cur_t)}{bt} | {bt}{name}{bt} | {dur:.2f}s | {desc} |")
            chunks.append(sig)
            cur_t += dur
            chunks.append(gap_cue)
            cur_t += len(gap_cue) / SR
        track_lines.append("")

    full = np.vstack(chunks)
    preview_wav = os.path.join(BASE, "_preview_tmp.wav")
    pcm = np.clip(np.round(full * 32767.0), -32768, 32767).astype(np.int16)
    with wave.open(preview_wav, "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())

    preview_mp3 = os.path.join(BASE, "Starfall_v45_v47_Audio_Preview.mp3")
    res = run([
        "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
        "-i", preview_wav, "-ar", "48000", "-ac", "2",
        "-c:a", "libmp3lame", "-b:a", "192k", preview_mp3
    ])
    os.remove(preview_wav)
    if res.returncode != 0:
        raise RuntimeError(f"Preview MP3 encode failed: {res.stderr}")

    track_lines.append(f"**Total Preview Duration:** {bt}{fmt_ts(cur_t)}{bt} ({cur_t:.1f}s)")
    with open(os.path.join(BASE, "PREVIEW_TRACKLIST.md"), "w") as f:
        f.write("\n".join(track_lines) + "\n")

    print(f"VERIFIED: {pass_count}/{pass_count + fail_count} files PASSED, {fail_count} FAILED")
    max_ogg = max(e["formats"]["ogg"]["true_peak_dbtp"] for e in all_metrics)
    max_m4a = max(e["formats"]["m4a"]["true_peak_dbtp"] for e in all_metrics)
    print(f"Max decoded true peak: OGG={max_ogg:.2f} dBTP, M4A={max_m4a:.2f} dBTP")
    print(f"Preview MP3: {preview_mp3} ({cur_t:.1f}s)")

if __name__ == "__main__":
    main()