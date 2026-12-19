#!/usr/bin/env python3
"""
AFTERGLOW: ORBITAL CHOIR V4.0 — Offline Cathedral Audio Synthesizer
Generates 22.05 kHz mono 16-bit PCM .wav files under public/assets/audio/
using deterministic numpy + scipy DSP (zero external network calls).

Budget: <= 6.5 MB total across 10 seamless BGM loops + 16 layered SFX cues.
"""
from __future__ import annotations

import math
import wave
from pathlib import Path
from typing import Sequence

import numpy as np
from scipy import signal

SR = 22050
ROOT = Path(__file__).resolve().parent.parent
AUDIO_DIR = ROOT / "public" / "assets" / "audio"
MAX_TOTAL_BYTES = int(6.5 * 1024 * 1024)


def save_wav_16bit_mono(
    path: Path,
    samples: np.ndarray,
    peak_db: float = -1.5,
    fade_in_ms: float = 0.0,
    fade_out_ms: float = 0.0,
) -> int:
    path.parent.mkdir(parents=True, exist_ok=True)
    x = np.asarray(samples, dtype=np.float64)
    # Remove DC offset
    x = x - np.mean(x)
    # Gentle musical soft saturation before peak scaling
    x = np.tanh(x * 0.92)
    peak = float(np.max(np.abs(x))) if x.size else 0.0
    target_amp = 10.0 ** (peak_db / 20.0)
    if peak > 1e-8:
        x = x * (target_amp / peak)
    # Apply requested fade-in / fade-out AFTER DC removal so sample[0] & sample[-1] hit exact 0.0
    if fade_in_ms > 0.0 and x.size > 0:
        n_in = min(x.size, max(1, int(round(fade_in_ms * 0.001 * SR))))
        x[:n_in] *= np.linspace(0.0, 1.0, n_in, endpoint=True)
    if fade_out_ms > 0.0 and x.size > 0:
        n_out = min(x.size, max(1, int(round(fade_out_ms * 0.001 * SR))))
        x[-n_out:] *= np.linspace(1.0, 0.0, n_out, endpoint=True)
    pcm = np.clip(np.round(x * 32767.0), -32767, 32767).astype("<i2")
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())
    return path.stat().st_size


def butter_lowpass(x: np.ndarray, cutoff_hz: float, order: int = 2) -> np.ndarray:
    nyq = 0.5 * SR
    wn = min(0.96, max(0.005, cutoff_hz / nyq))
    b, a = signal.butter(order, wn, btype="low")
    return signal.lfilter(b, a, x)


def butter_highpass(x: np.ndarray, cutoff_hz: float, order: int = 2) -> np.ndarray:
    nyq = 0.5 * SR
    wn = min(0.96, max(0.002, cutoff_hz / nyq))
    b, a = signal.butter(order, wn, btype="high")
    return signal.lfilter(b, a, x)


def bandpass_resonator(x: np.ndarray, center_hz: float, q: float = 4.0) -> np.ndarray:
    nyq = 0.5 * SR
    w0 = min(0.95, max(0.01, center_hz / nyq))
    bw = w0 / max(0.5, q)
    low = max(0.002, w0 - bw * 0.5)
    high = min(0.98, w0 + bw * 0.5)
    if high <= low:
        return x
    b, a = signal.butter(2, [low, high], btype="band")
    return signal.lfilter(b, a, x)


def comb_filter(x: np.ndarray, delay_samples: int, feedback: float, damp: float = 0.28) -> np.ndarray:
    """Damped feedback comb filter using scipy.signal.lfilter."""
    d = max(4, int(delay_samples))
    # H(z) = z^-d / (1 - g * (1-damp)/(1 - damp z^-1) * z^-d)
    # Approximate cleanly with one-pole lowpassed feedback via rational transfer function:
    # (1 - damp z^-1) y[n] = (1 - damp z^-1) x[n-d] + feedback*(1-damp)*y[n-d]
    b = np.zeros(d + 2, dtype=np.float64)
    b[d] = 1.0
    b[d + 1] = -damp
    a = np.zeros(d + 2, dtype=np.float64)
    a[0] = 1.0
    a[1] = -damp
    a[d] = -feedback * (1.0 - damp)
    return signal.lfilter(b, a, x)


def allpass_filter(x: np.ndarray, delay_samples: int, gain: float = 0.5) -> np.ndarray:
    d = max(4, int(delay_samples))
    b = np.zeros(d + 1, dtype=np.float64)
    b[0] = -gain
    b[d] = 1.0
    a = np.zeros(d + 1, dtype=np.float64)
    a[0] = 1.0
    a[d] = -gain
    return signal.lfilter(b, a, x)


def cathedral_reverb(
    x: np.ndarray,
    wet: float = 0.34,
    room_scale: float = 1.0,
    rt_feedback: float = 0.78,
    damp: float = 0.34,
    tail_sec: float = 1.6,
) -> np.ndarray:
    """Schroeder/Moorer cathedral reverb with early reflections + 4 damped combs + 2 allpasses."""
    tail_n = int(round(tail_sec * SR))
    xp = np.pad(x, (0, tail_n)) if tail_n > 0 else x.copy()

    # Early stone hall reflections
    early = np.zeros_like(xp)
    for ms, amp in ((17.0, 0.28), (31.0, 0.22), (47.0, 0.17), (73.0, 0.12)):
        ds = int(round(ms * room_scale * 0.001 * SR))
        if 0 < ds < len(xp):
            early[ds:] += xp[:-ds] * amp

    # Pre-delay + warmth LP before late tank
    pre_d = int(round(0.022 * SR))
    tank_in = np.zeros_like(xp)
    if pre_d < len(xp):
        tank_in[pre_d:] = butter_lowpass(xp[:-pre_d], 5200.0, order=2)

    comb_delays_ms = (29.7, 37.1, 41.1, 43.7)
    comb_sum = np.zeros_like(xp)
    for ms in comb_delays_ms:
        d = int(round(ms * room_scale * 0.001 * SR))
        comb_sum += comb_filter(tank_in, d, feedback=rt_feedback, damp=damp)
    comb_sum *= 0.25

    diff = allpass_filter(comb_sum, int(round(5.0 * room_scale * 0.001 * SR)), gain=0.52)
    diff = allpass_filter(diff, int(round(1.7 * room_scale * 0.001 * SR)), gain=0.46)
    wet_sig = butter_lowpass(early * 0.45 + diff * 0.85, 5800.0, order=2)
    return xp * (1.0 - wet * 0.35) + wet_sig * wet


def env_adsr(n: int, attack_s: float, decay_s: float, sustain: float, release_s: float) -> np.ndarray:
    if n <= 0:
        return np.zeros(0, dtype=np.float64)
    a = min(n, max(1, int(round(attack_s * SR))))
    d = min(max(0, n - a), int(round(decay_s * SR)))
    r = min(max(0, n - a - d), max(1, int(round(release_s * SR))))
    s = max(0, n - a - d - r)
    parts = [
        np.linspace(0.0, 1.0, a, endpoint=False),
        np.linspace(1.0, sustain, d, endpoint=False) if d > 0 else np.empty(0),
        np.full(s, sustain, dtype=np.float64) if s > 0 else np.empty(0),
        np.linspace(sustain, 0.0, r, endpoint=True) if r > 0 else np.empty(0),
    ]
    out = np.concatenate(parts)
    if len(out) < n:
        out = np.pad(out, (0, n - len(out)))
    return out[:n]


def additive_saw(phase: np.ndarray, max_harm: int = 18) -> np.ndarray:
    out = np.zeros_like(phase)
    for k in range(1, max_harm + 1):
        out += np.sin(phase * k) / k
    return out * (2.0 / math.pi) * 0.72


def pipe_organ_note(freq_hz: float, dur_s: float, rng: np.random.Generator, brightness: float = 1.0) -> np.ndarray:
    """Multi-stop cathedral pipe organ (16'+8'+4'+2-2/3' + chiff breath transient)."""
    n = max(64, int(round(dur_s * SR)))
    t = np.arange(n, dtype=np.float64) / SR
    # Subtle natural windchest pitch drift
    drift = 1.0 + 0.0012 * np.sin(2.0 * math.pi * 0.6 * t)
    phase = 2.0 * math.pi * np.cumsum(np.full(n, freq_hz / SR) * drift)

    # 8' Principal + 16' Sub-bourdon + 4' Octave + 2-2/3' Nazard + 2' Superoctave
    sig = (
        0.34 * np.sin(phase * 0.5)
        + 0.45 * np.sin(phase)
        + 0.24 * np.sin(phase * 2.0)
        + 0.14 * np.sin(phase * 3.0)
        + 0.10 * np.sin(phase * 4.0)
        + 0.06 * np.sin(phase * 5.0)
        + 0.04 * np.sin(phase * 6.0)
    )
    # Slight chorused rank detune
    sig += 0.18 * np.sin(phase * 1.0028 + 0.7) + 0.12 * np.sin(phase * 1.997 + 1.4)

    # Pipe chiff (initial breath air transient)
    chiff_n = min(n, int(0.065 * SR))
    if chiff_n > 8:
        noise = rng.standard_normal(chiff_n)
        chiff = bandpass_resonator(noise, min(4200.0, freq_hz * 3.5), q=3.0)
        chiff *= np.hanning(chiff_n) * 0.22
        sig[:chiff_n] += chiff

    cutoff = min(5800.0, max(450.0, freq_hz * 7.5 * brightness))
    sig = butter_lowpass(sig, cutoff, order=2)
    env = env_adsr(n, attack_s=0.055, decay_s=0.14, sustain=0.82, release_s=min(0.28, dur_s * 0.35))
    return sig * env


def choir_pad_note(
    freq_hz: float,
    dur_s: float,
    vowel: str = "oh",
    vibrato_hz: float = 5.1,
    vibrato_cents: float = 11.0,
) -> np.ndarray:
    """Formanted gothic choir voice with natural vibrato and choral ensemble detune."""
    n = max(64, int(round(dur_s * SR)))
    t = np.arange(n, dtype=np.float64) / SR
    vib_depth = (2.0 ** (vibrato_cents / 1200.0) - 1.0) * np.clip(t / 0.35, 0.0, 1.0)
    vib = 1.0 + vib_depth * np.sin(2.0 * math.pi * vibrato_hz * t)

    raw = np.zeros(n, dtype=np.float64)
    for det_cents, ph_off, amp in ((-9.0, 0.0, 0.34), (0.0, 1.1, 0.40), (8.5, 2.3, 0.34)):
        f_inst = freq_hz * (2.0 ** (det_cents / 1200.0)) * vib
        phase = 2.0 * math.pi * np.cumsum(f_inst / SR) + ph_off
        raw += amp * additive_saw(phase, max_harm=16)

    if vowel == "ah":
        formants = ((710.0, 5.2, 0.52), (1180.0, 6.4, 0.34), (2480.0, 7.5, 0.14))
    elif vowel == "oo":
        formants = ((320.0, 5.8, 0.62), (760.0, 6.5, 0.26), (2180.0, 7.5, 0.10))
    else:  # 'oh'
        formants = ((450.0, 5.4, 0.58), (840.0, 6.2, 0.30), (2320.0, 7.5, 0.12))

    voiced = np.zeros(n, dtype=np.float64)
    for cf, q, gain in formants:
        voiced += bandpass_resonator(raw, cf, q=q) * gain

    env = env_adsr(n, attack_s=min(0.42, dur_s * 0.28), decay_s=0.2, sustain=0.86, release_s=min(0.55, dur_s * 0.35))
    return voiced * env * 1.45


def bowed_string_note(freq_hz: float, dur_s: float, attack_s: float = 0.18, brightness: float = 1.0) -> np.ndarray:
    """Rich chorused bowed string section note."""
    n = max(64, int(round(dur_s * SR)))
    t = np.arange(n, dtype=np.float64) / SR
    vib = 1.0 + 0.0045 * np.clip(t / 0.25, 0.0, 1.0) * np.sin(2.0 * math.pi * 5.5 * t)
    sig = np.zeros(n, dtype=np.float64)
    for cents, ph in ((-11.0, 0.3), (-3.0, 1.5), (4.0, 2.7), (12.0, 4.1)):
        f = freq_hz * (2.0 ** (cents / 1200.0)) * vib
        phase = 2.0 * math.pi * np.cumsum(f / SR) + ph
        sig += 0.25 * additive_saw(phase, max_harm=14)
    cutoff = min(4800.0, max(520.0, freq_hz * 6.2 * brightness))
    sig = butter_lowpass(sig, cutoff, order=2)
    env = env_adsr(n, attack_s=min(attack_s, dur_s * 0.4), decay_s=0.12, sustain=0.78, release_s=min(0.32, dur_s * 0.35))
    return sig * env


def bell_celesta_note(freq_hz: float, dur_s: float, bell_mode: bool = False) -> np.ndarray:
    """Inharmonic cathedral bell or crystalline celesta chime."""
    n = max(64, int(round(dur_s * SR)))
    t = np.arange(n, dtype=np.float64) / SR
    if bell_mode:
        partials = ((0.5, 0.28, 1.4), (1.0, 0.42, 1.1), (1.183, 0.24, 0.85), (1.506, 0.16, 0.65), (2.0, 0.18, 0.55), (2.756, 0.09, 0.35))
    else:
        partials = ((1.0, 0.55, 0.85), (2.0, 0.22, 0.45), (3.02, 0.10, 0.28), (4.15, 0.05, 0.18))
    out = np.zeros(n, dtype=np.float64)
    atk = 1.0 - np.exp(-t / 0.006)
    for ratio, amp, decay_scale in partials:
        tau = max(0.08, dur_s * 0.42 * decay_scale)
        out += amp * np.sin(2.0 * math.pi * (freq_hz * ratio) * t) * np.exp(-t / tau)
    return out * atk * np.linspace(1.0, 0.0, n) ** 0.35


def timpani_hit(freq_hz: float, dur_s: float, rng: np.random.Generator, punch: float = 1.0) -> np.ndarray:
    n = max(64, int(round(dur_s * SR)))
    t = np.arange(n, dtype=np.float64) / SR
    f_curve = freq_hz * (1.0 + 0.95 * np.exp(-t / 0.032))
    phase = 2.0 * math.pi * np.cumsum(f_curve / SR)
    body = (0.72 * np.sin(phase) + 0.26 * np.sin(phase * 1.52)) * np.exp(-t / max(0.10, dur_s * 0.36))
    # Felt mallet thud
    mallet_n = min(n, int(0.05 * SR))
    mallet = butter_lowpass(rng.standard_normal(mallet_n), 540.0, order=2) * np.exp(-np.arange(mallet_n) / (0.014 * SR))
    body[:mallet_n] += mallet * 0.55 * punch
    return body * (1.0 - np.exp(-t / 0.004))


def snare_anvil_hit(dur_s: float, rng: np.random.Generator, metallic: bool = False) -> np.ndarray:
    n = max(32, int(round(dur_s * SR)))
    t = np.arange(n, dtype=np.float64) / SR
    noise = rng.standard_normal(n)
    snare = bandpass_resonator(noise, 1850.0, q=1.4) * np.exp(-t / 0.065) * 0.45
    tone = np.sin(2.0 * math.pi * (175.0 * np.exp(-t / 0.04) + 115.0) * t) * np.exp(-t / 0.055) * 0.38
    out = snare + tone
    if metallic:
        ring = (
            np.sin(2.0 * math.pi * 640.0 * t) * 0.16
            + np.sin(2.0 * math.pi * 1190.0 * t) * 0.12
            + np.sin(2.0 * math.pi * 1940.0 * t) * 0.08
        ) * np.exp(-t / 0.14)
        out += ring
    return out


def mix_into(buf: np.ndarray, start_s: float, sig: np.ndarray, gain: float = 1.0) -> None:
    idx = int(round(start_s * SR))
    if idx >= len(buf) or len(sig) == 0:
        return
    if idx < 0:
        sig = sig[-idx:]
        idx = 0
    end = min(len(buf), idx + len(sig))
    buf[idx:end] += sig[: end - idx] * gain


def render_seamless_bgm(
    track_id: str,
    seed: int,
    step_sec: float,
    chords: Sequence[Sequence[float]],
    bass_roots: Sequence[float],
    arp_notes: Sequence[float],
    melody_notes: Sequence[tuple[float, float, float]],  # (beat_offset, freq_hz, dur_beats)
    vowel: str = "oh",
    percussion: str = "none",
    reverb_wet: float = 0.36,
    orbital_pulse: bool = False,
    bell_bars: bool = True,
    bright: float = 1.0,
) -> tuple[Path, int]:
    """
    Renders a 4-bar seamless loop by placing musical events across 16 beats,
    applying cathedral reverb with a 2.0s tail, and overlap-adding the tail cleanly
    back into the beginning of the loop so boundary looping is click-free.
    """
    rng = np.random.default_rng(seed)
    beats_per_bar = 4
    total_beats = len(chords) * beats_per_bar
    loop_sec = total_beats * step_sec
    loop_n = int(round(loop_sec * SR))
    tail_sec = 2.0
    dry = np.zeros(loop_n + int(round(tail_sec * SR)), dtype=np.float64)

    bar_dur = beats_per_bar * step_sec

    for bar_idx, chord in enumerate(chords):
        bar_t = bar_idx * bar_dur
        root = bass_roots[bar_idx % len(bass_roots)]
        # Pipe organ pedal + warm octave
        mix_into(dry, bar_t, pipe_organ_note(root, bar_dur * 1.06, rng, brightness=bright), gain=0.40)

        # Formanted choir + bowed string chord pad
        for voice_i, freq in enumerate(chord):
            mix_into(dry, bar_t, choir_pad_note(freq, bar_dur * 1.08, vowel=vowel), gain=0.22)
            mix_into(
                dry,
                bar_t,
                bowed_string_note(freq * (2.0 if voice_i == 0 else 1.0), bar_dur * 1.05, attack_s=0.24, brightness=bright),
                gain=0.14,
            )

        if bell_bars and bar_idx % 2 == 0:
            mix_into(dry, bar_t, bell_celesta_note(root * 4.0, min(2.4, bar_dur * 0.9), bell_mode=True), gain=0.13)

        # Percussion per beat
        for b in range(beats_per_bar):
            bt = bar_t + b * step_sec
            if percussion == "slow_pulse" and b == 0:
                mix_into(dry, bt, timpani_hit(root * 1.25, 0.55, rng, punch=0.85), gain=0.34)
            elif percussion == "boss_timpani":
                if b in (0, 2):
                    mix_into(dry, bt, timpani_hit(root * 1.2, 0.45, rng, punch=1.1), gain=0.42)
                if b in (1, 3):
                    mix_into(dry, bt, snare_anvil_hit(0.24, rng, metallic=orbital_pulse), gain=0.28)
                    mix_into(dry, bt + step_sec * 0.5, timpani_hit(root * 1.5, 0.30, rng, punch=0.8), gain=0.24)
            elif percussion == "march":
                if b in (0, 2):
                    mix_into(dry, bt, timpani_hit(root * 1.25, 0.42, rng, punch=0.9), gain=0.32)
                if b == 3:
                    mix_into(dry, bt + step_sec * 0.5, snare_anvil_hit(0.18, rng, metallic=False), gain=0.18)

    # 8th-note or quarter-note celesta / string arpeggio
    arp_step = step_sec * (0.5 if percussion == "boss_timpani" else 1.0)
    arp_count = int(round(loop_sec / arp_step))
    for i in range(arp_count):
        t0 = i * arp_step
        f_arp = arp_notes[i % len(arp_notes)]
        mix_into(
            dry,
            t0,
            bell_celesta_note(f_arp, arp_step * 1.55, bell_mode=False),
            gain=0.14 if percussion == "boss_timpani" else 0.12,
        )
        if orbital_pulse and i % 2 == 0:
            # Subtle warm 60Hz sub-harmonic relay pulse + crystalline tick (not harsh square buzz)
            n_p = int(round(arp_step * 0.75 * SR))
            tp = np.arange(n_p, dtype=np.float64) / SR
            p_sig = (np.sin(2.0 * math.pi * 60.0 * tp) * 0.55 + np.sin(2.0 * math.pi * 120.0 * tp) * 0.25) * np.exp(-tp / 0.09)
            mix_into(dry, t0, p_sig, gain=0.24)

    # Expressive solo string/brass melody line
    for beat_off, m_freq, dur_b in melody_notes:
        mix_into(
            dry,
            beat_off * step_sec,
            bowed_string_note(m_freq, dur_b * step_sec, attack_s=0.09, brightness=bright * 1.15),
            gain=0.23,
        )

    # Cathedral reverb
    wet = cathedral_reverb(dry, wet=reverb_wet, room_scale=1.08, rt_feedback=0.79, damp=0.33, tail_sec=tail_sec)

    # Circular overlap-add tail back into [0:loop_n] for mathematically seamless looping
    loop_out = wet[:loop_n].copy()
    overflow = wet[loop_n:].copy()
    wrap_len = min(loop_n, len(overflow))
    ov_fade = min(440, wrap_len // 4)
    if ov_fade > 0:
        overflow[wrap_len - ov_fade : wrap_len] *= np.linspace(1.0, 0.0, ov_fade)
    loop_out[:wrap_len] += overflow[:wrap_len]

    out_path = AUDIO_DIR / f"bgm_{track_id}.wav"
    sz = save_wav_16bit_mono(out_path, loop_out, peak_db=-1.6)
    return out_path, sz


def generate_all_bgm() -> list[tuple[Path, int]]:
    results: list[tuple[Path, int]] = []
    # 1. title (10.56s)
    results.append(render_seamless_bgm(
        "title", seed=101, step_sec=0.66,
        bass_roots=[65.41, 61.74, 58.27, 49.0],
        chords=[[130.81, 155.56, 196.0], [123.47, 146.83, 196.0], [116.54, 146.83, 174.61], [98.0, 123.47, 146.83]],
        arp_notes=[261.63, 311.13, 392.0, 311.13, 293.66, 261.63, 233.08, 196.0],
        melody_notes=[(0.5, 392.0, 1.5), (2.0, 466.16, 1.5), (4.0, 440.0, 2.0), (6.5, 392.0, 1.5), (8.0, 349.23, 2.5), (12.0, 293.66, 3.0)],
        vowel="oh", percussion="none", reverb_wet=0.42, bright=0.95,
    ))
    # 2. bellwether (10.24s)
    results.append(render_seamless_bgm(
        "bellwether", seed=102, step_sec=0.64,
        bass_roots=[73.42, 65.41, 58.27, 55.0],
        chords=[[146.83, 174.61, 220.0], [130.81, 164.81, 196.0], [116.54, 146.83, 174.61], [110.0, 138.59, 164.81]],
        arp_notes=[293.66, 349.23, 440.0, 349.23, 329.63, 293.66, 261.63, 220.0],
        melody_notes=[(1.0, 440.0, 2.0), (3.5, 392.0, 1.5), (5.0, 349.23, 2.0), (8.0, 329.63, 2.0), (11.0, 293.66, 2.0), (13.0, 277.18, 2.2)],
        vowel="oh", percussion="none", reverb_wet=0.40, bright=0.88,
    ))
    # 3. causeway (9.60s)
    results.append(render_seamless_bgm(
        "causeway", seed=103, step_sec=0.60,
        bass_roots=[65.41, 51.91, 43.65, 49.0],
        chords=[[130.81, 155.56, 196.0], [103.83, 130.81, 155.56], [87.31, 130.81, 174.61], [98.0, 123.47, 146.83]],
        arp_notes=[261.63, 311.13, 392.0, 415.3, 392.0, 311.13, 293.66, 246.94],
        melody_notes=[(0.0, 261.63, 1.5), (2.0, 311.13, 1.5), (4.0, 392.0, 2.5), (8.0, 349.23, 2.0), (10.5, 311.13, 1.5), (12.0, 293.66, 3.0)],
        vowel="oh", percussion="march", reverb_wet=0.36, bright=1.0,
    ))
    # 4. cistern (10.24s)
    results.append(render_seamless_bgm(
        "cistern", seed=104, step_sec=0.64,
        bass_roots=[55.0, 58.27, 51.91, 49.0],
        chords=[[110.0, 130.81, 164.81], [116.54, 146.83, 174.61], [103.83, 130.81, 155.56], [98.0, 123.47, 146.83]],
        arp_notes=[220.0, 233.08, 261.63, 220.0, 196.0, 174.61, 164.81, 146.83],
        melody_notes=[(1.5, 329.63, 2.0), (4.5, 349.23, 2.0), (8.0, 311.13, 2.5), (12.0, 293.66, 3.0)],
        vowel="oo", percussion="slow_pulse", reverb_wet=0.45, bell_bars=False, bright=0.72,
    ))
    # 5. cloister (9.92s)
    results.append(render_seamless_bgm(
        "cloister", seed=105, step_sec=0.62,
        bass_roots=[82.41, 65.41, 73.42, 61.74],
        chords=[[164.81, 196.0, 246.94], [130.81, 164.81, 246.94], [146.83, 185.0, 220.0], [123.47, 164.81, 185.0]],
        arp_notes=[329.63, 392.0, 493.88, 587.33, 493.88, 392.0, 369.99, 329.63],
        melody_notes=[(0.0, 493.88, 2.0), (2.5, 587.33, 1.5), (4.0, 659.25, 2.5), (8.0, 587.33, 2.0), (12.0, 493.88, 3.0)],
        vowel="ah", percussion="none", reverb_wet=0.42, bright=1.18,
    ))
    # 6. meridian (9.28s)
    results.append(render_seamless_bgm(
        "meridian", seed=106, step_sec=0.58,
        bass_roots=[61.74, 49.0, 41.2, 46.25],
        chords=[[123.47, 146.83, 185.0], [98.0, 146.83, 196.0], [82.41, 123.47, 164.81], [92.5, 138.59, 185.0]],
        arp_notes=[246.94, 293.66, 369.99, 293.66, 261.63, 329.63, 293.66, 246.94],
        melody_notes=[(0.0, 369.99, 2.0), (2.0, 440.0, 1.5), (4.0, 392.0, 2.0), (8.0, 329.63, 2.0), (12.0, 369.99, 3.0)],
        vowel="ah", percussion="march", reverb_wet=0.37, bright=1.08,
    ))
    # 7. spire (9.28s)
    results.append(render_seamless_bgm(
        "spire", seed=107, step_sec=0.58,
        bass_roots=[73.42, 58.27, 49.0, 55.0],
        chords=[[146.83, 174.61, 220.0, 277.18], [116.54, 174.61, 233.08, 293.66], [98.0, 146.83, 196.0, 233.08], [110.0, 164.81, 220.0, 277.18]],
        arp_notes=[293.66, 349.23, 440.0, 554.37, 440.0, 392.0, 349.23, 293.66],
        melody_notes=[(0.0, 587.33, 2.0), (3.0, 554.37, 1.0), (4.0, 523.25, 2.5), (8.0, 466.16, 2.0), (12.0, 440.0, 3.0)],
        vowel="ah", percussion="slow_pulse", reverb_wet=0.40, bright=1.22,
    ))
    # 8. boss_p1 (8.32s)
    results.append(render_seamless_bgm(
        "boss_p1", seed=108, step_sec=0.52,
        bass_roots=[65.41, 69.3, 58.27, 49.0],
        chords=[[130.81, 155.56, 196.0], [138.59, 174.61, 207.65], [116.54, 138.59, 174.61], [98.0, 123.47, 155.56]],
        arp_notes=[261.63, 311.13, 392.0, 311.13, 415.3, 392.0, 311.13, 246.94],
        melody_notes=[(0.0, 392.0, 1.5), (1.5, 415.3, 1.5), (3.0, 392.0, 1.0), (4.0, 349.23, 2.0), (8.0, 466.16, 1.5), (10.0, 415.3, 1.5), (12.0, 392.0, 3.0)],
        vowel="ah", percussion="boss_timpani", reverb_wet=0.33, bright=1.18,
    ))
    # 9. boss_p2_veil_break (8.00s)
    results.append(render_seamless_bgm(
        "boss_p2_veil_break", seed=109, step_sec=0.50,
        bass_roots=[60.0, 63.5, 56.7, 53.5],
        chords=[[120.0, 146.83, 180.0, 233.08], [127.0, 155.56, 190.5, 246.94], [113.4, 142.8, 174.61, 220.0], [107.0, 138.59, 164.81, 207.65]],
        arp_notes=[480.0, 587.33, 698.46, 587.33, 480.0, 554.37, 659.25, 440.0],
        melody_notes=[(0.0, 480.0, 1.2), (1.5, 554.37, 1.2), (3.0, 659.25, 1.0), (4.0, 622.25, 2.0), (8.0, 587.33, 1.5), (10.0, 523.25, 1.5), (12.0, 480.0, 2.5)],
        vowel="ah", percussion="boss_timpani", reverb_wet=0.35, orbital_pulse=True, bright=1.32,
    ))
    # 10. victory (10.24s)
    results.append(render_seamless_bgm(
        "victory", seed=110, step_sec=0.64,
        bass_roots=[73.42, 65.41, 49.0, 73.42],
        chords=[[146.83, 174.61, 220.0], [130.81, 164.81, 196.0], [98.0, 146.83, 196.0, 246.94], [146.83, 185.0, 220.0, 293.66]],
        arp_notes=[293.66, 369.99, 440.0, 587.33, 523.25, 493.88, 440.0, 369.99],
        melody_notes=[(0.0, 440.0, 2.0), (2.0, 493.88, 2.0), (4.0, 523.25, 2.0), (8.0, 587.33, 2.5), (12.0, 739.99, 3.5)],
        vowel="oh", percussion="none", reverb_wet=0.42, bright=1.15,
    ))
    return results


def generate_all_sfx() -> list[tuple[Path, int]]:
    rng = np.random.default_rng(4040)
    results: list[tuple[Path, int]] = []

    def emit(name: str, dry: np.ndarray, wet: float = 0.28, tail_s: float = 0.35, peak_db: float = -1.2) -> None:
        out = cathedral_reverb(dry, wet=wet, room_scale=0.95, rt_feedback=0.68, damp=0.38, tail_sec=tail_s)
        # Trim trailing near-silence to keep WAV compact
        thresh = 0.0018 * (float(np.max(np.abs(out))) + 1e-8)
        idx = np.where(np.abs(out) > thresh)[0]
        if len(idx) > 0:
            end_i = min(len(out), int(idx[-1]) + int(0.08 * SR))
            out = out[: max(int(0.16 * SR), end_i)]
        fade_end = min(len(out), int(0.025 * SR))
        out[-fade_end:] *= np.linspace(1.0, 0.0, fade_end)
        p = AUDIO_DIR / f"{name}.wav"
        sz = save_wav_16bit_mono(p, out, peak_db=peak_db, fade_in_ms=2.0, fade_out_ms=25.0)
        results.append((p, sz))

    # 1. sfx_bell_toll (~2.2s)
    n = int(1.6 * SR)
    t = np.arange(n, dtype=np.float64) / SR
    f0 = 196.0
    bell = np.zeros(n, dtype=np.float64)
    for ratio, amp, tau in ((0.5, 0.35, 1.4), (1.0, 0.45, 1.25), (1.183, 0.28, 0.95), (1.506, 0.18, 0.72), (2.0, 0.20, 0.62), (2.756, 0.10, 0.38), (3.42, 0.06, 0.22)):
        bell += amp * np.sin(2.0 * math.pi * f0 * ratio * t + 0.3 * np.sin(2.0 * math.pi * 4.5 * t)) * np.exp(-t / tau)
    clapper = bandpass_resonator(rng.standard_normal(int(0.08 * SR)), 1100.0, q=2.0) * np.exp(-np.arange(int(0.08 * SR)) / (0.015 * SR))
    bell[: len(clapper)] += clapper * 0.55
    bell *= (1.0 - np.exp(-t / 0.004))
    emit("sfx_bell_toll", bell, wet=0.42, tail_s=0.85)

    # 2. sfx_sword_swing
    n = int(0.22 * SR)
    t = np.arange(n, dtype=np.float64) / SR
    noise = rng.standard_normal(n)
    whoosh = bandpass_resonator(noise, 1450.0, q=1.5) * np.sin(math.pi * (t / 0.22)) ** 0.7
    edge = np.sin(2.0 * math.pi * np.cumsum((780.0 * np.exp(-t / 0.12) + 260.0) / SR)) * np.exp(-t / 0.09) * 0.18
    emit("sfx_sword_swing", whoosh * 0.8 + edge, wet=0.18, tail_s=0.14)

    # 3. sfx_sword_heavy
    n = int(0.36 * SR)
    t = np.arange(n, dtype=np.float64) / SR
    noise = rng.standard_normal(n)
    low_air = butter_lowpass(noise, 900.0, order=2) * np.sin(math.pi * (t / 0.36)) ** 0.6
    steel = np.sin(2.0 * math.pi * np.cumsum((420.0 * np.exp(-t / 0.16) + 125.0) / SR)) * np.exp(-t / 0.16) * 0.32
    emit("sfx_sword_heavy", low_air * 0.75 + steel, wet=0.22, tail_s=0.20)

    # 4. sfx_plunge_impact
    n = int(0.55 * SR)
    t = np.arange(n, dtype=np.float64) / SR
    sub = np.sin(2.0 * math.pi * np.cumsum((150.0 * np.exp(-t / 0.08) + 34.0) / SR)) * np.exp(-t / 0.22) * 0.78
    debris = butter_lowpass(rng.standard_normal(n), 1800.0, order=2) * np.exp(-t / 0.14) * 0.55
    crack = bandpass_resonator(rng.standard_normal(n), 2400.0, q=2.2) * np.exp(-t / 0.05) * 0.45
    emit("sfx_plunge_impact", sub + debris + crack, wet=0.35, tail_s=0.35)

    # 5. sfx_riposte_boom
    n = int(0.80 * SR)
    t = np.arange(n, dtype=np.float64) / SR
    sub = np.sin(2.0 * math.pi * np.cumsum((160.0 * np.exp(-t / 0.09) + 32.0) / SR)) * np.exp(-t / 0.30) * 0.72
    pierce = np.sin(2.0 * math.pi * np.cumsum((2200.0 * np.exp(-t / 0.18) + 640.0) / SR)) * np.exp(-t / 0.19) * 0.35
    bell_under = bell_celesta_note(146.83, 0.80, bell_mode=True) * 0.45
    emit("sfx_riposte_boom", sub + pierce + bell_under, wet=0.38, tail_s=0.50)

    # 6. sfx_stagger_boom
    n = int(0.60 * SR)
    t = np.arange(n, dtype=np.float64) / SR
    boom = np.sin(2.0 * math.pi * np.cumsum((185.0 * np.exp(-t / 0.12) + 42.0) / SR)) * np.exp(-t / 0.26) * 0.75
    crunch = bandpass_resonator(rng.standard_normal(n), 780.0, q=1.5) * np.exp(-t / 0.12) * 0.52
    emit("sfx_stagger_boom", boom + crunch, wet=0.36, tail_s=0.36)

    # 7. sfx_hit_flesh
    n = int(0.24 * SR)
    t = np.arange(n, dtype=np.float64) / SR
    thump = np.sin(2.0 * math.pi * np.cumsum((160.0 * np.exp(-t / 0.04) + 48.0) / SR)) * np.exp(-t / 0.08) * 0.72
    snap = bandpass_resonator(rng.standard_normal(n), 1150.0, q=1.2) * np.exp(-t / 0.045) * 0.55
    emit("sfx_hit_flesh", thump + snap, wet=0.16, tail_s=0.12)

    # 8. sfx_parry_clang
    n = int(0.55 * SR)
    t = np.arange(n, dtype=np.float64) / SR
    clang = (
        0.34 * np.sin(2.0 * math.pi * 1790.0 * t) * np.exp(-t / 0.28)
        + 0.28 * np.sin(2.0 * math.pi * 2680.0 * t) * np.exp(-t / 0.24)
        + 0.20 * np.sin(2.0 * math.pi * 3590.0 * t) * np.exp(-t / 0.18)
        + 0.14 * np.sin(2.0 * math.pi * 4820.0 * t) * np.exp(-t / 0.12)
    )
    spark = butter_highpass(rng.standard_normal(n), 2800.0, order=2) * np.exp(-t / 0.04) * 0.45
    emit("sfx_parry_clang", clang + spark, wet=0.34, tail_s=0.35)

    # 9. sfx_guard_block
    n = int(0.25 * SR)
    t = np.arange(n, dtype=np.float64) / SR
    thud = np.sin(2.0 * math.pi * np.cumsum((240.0 * np.exp(-t / 0.04) + 86.0) / SR)) * np.exp(-t / 0.09) * 0.65
    iron = (np.sin(2.0 * math.pi * 620.0 * t) + 0.5 * np.sin(2.0 * math.pi * 930.0 * t)) * np.exp(-t / 0.065) * 0.26
    emit("sfx_guard_block", thud + iron, wet=0.22, tail_s=0.14)

    # 10. sfx_dodge_whoosh
    n = int(0.22 * SR)
    t = np.arange(n, dtype=np.float64) / SR
    cloak = bandpass_resonator(rng.standard_normal(n), 620.0, q=1.2) * np.sin(math.pi * t / 0.22) ** 0.8
    air = butter_lowpass(rng.standard_normal(n), 380.0, order=2) * np.exp(-t / 0.10) * 0.45
    emit("sfx_dodge_whoosh", cloak * 0.72 + air, wet=0.16, tail_s=0.12)

    # 11. sfx_float_chime
    n = int(0.65 * SR)
    chime = np.zeros(n, dtype=np.float64)
    for idx, f in enumerate((587.33, 880.0, 1174.66, 1396.91)):
        mix_into(chime, idx * 0.045, bell_celesta_note(f, 0.45, bell_mode=False), gain=0.28)
    emit("sfx_float_chime", chime, wet=0.38, tail_s=0.35)

    # 12. sfx_footstep
    n = int(0.14 * SR)
    t = np.arange(n, dtype=np.float64) / SR
    grit = bandpass_resonator(rng.standard_normal(n), 460.0, q=1.3) * np.exp(-t / 0.032) * 0.68
    heel = np.sin(2.0 * math.pi * 115.0 * np.exp(-t / 0.02) * t) * np.exp(-t / 0.025) * 0.55
    emit("sfx_footstep", grit + heel, wet=0.15, tail_s=0.09)

    # 13. sfx_heal
    n = int(0.80 * SR)
    heal = np.zeros(n, dtype=np.float64)
    for idx, f in enumerate((293.66, 440.0, 587.33, 739.99)):
        mix_into(heal, idx * 0.06, choir_pad_note(f, 0.55, vowel="ah"), gain=0.25)
        mix_into(heal, idx * 0.06, bell_celesta_note(f * 2.0, 0.45, bell_mode=False), gain=0.18)
    emit("sfx_heal", heal, wet=0.40, tail_s=0.38)

    # 14. sfx_veil_break
    n = int(0.90 * SR)
    t = np.arange(n, dtype=np.float64) / SR
    glass = butter_highpass(rng.standard_normal(n), 2500.0, order=2) * np.exp(-t / 0.22) * 0.55
    shards = np.zeros(n, dtype=np.float64)
    for idx, f in enumerate((3420, 4280, 5190, 3890, 6120, 4740)):
        mix_into(shards, idx * 0.03, bell_celesta_note(f, 0.18, bell_mode=False), gain=0.18)
    servo = np.sin(2.0 * math.pi * np.cumsum((1280.0 * np.exp(-t / 0.22) + 120.0) / SR)) * np.exp(-t / 0.36) * 0.35
    sub = np.sin(2.0 * math.pi * np.cumsum((118.0 * np.exp(-t / 0.10) + 34.0) / SR)) * np.exp(-t / 0.32) * 0.65
    emit("sfx_veil_break", glass + shards + servo + sub, wet=0.40, tail_s=0.45)

    # 15. sfx_rite_pulse
    n = int(0.55 * SR)
    t = np.arange(n, dtype=np.float64) / SR
    pulse_tone = np.sin(2.0 * math.pi * np.cumsum((780.0 * np.exp(-t / 0.14) + 220.0) / SR)) * np.exp(-t / 0.24) * 0.45
    sub = np.sin(2.0 * math.pi * np.cumsum((110.0 * np.exp(-t / 0.08) + 45.0) / SR)) * np.exp(-t / 0.18) * 0.40
    rite_sig = pulse_tone + sub
    mix_into(rite_sig, 0.0, bell_celesta_note(880.0, 0.50, bell_mode=True), gain=0.42)
    emit("sfx_rite_pulse", rite_sig, wet=0.35, tail_s=0.32)

    # 16. sfx_ui_confirm
    n = int(0.28 * SR)
    ui = np.zeros(n, dtype=np.float64)
    mix_into(ui, 0.0, bell_celesta_note(523.25, 0.22, bell_mode=False), gain=0.42)
    mix_into(ui, 0.042, bell_celesta_note(783.99, 0.24, bell_mode=False), gain=0.38)
    click = bandpass_resonator(rng.standard_normal(int(0.02 * SR)), 2200.0, q=2.5) * np.exp(-np.arange(int(0.02 * SR)) / (0.004 * SR))
    ui[: len(click)] += click * 0.35
    emit("sfx_ui_confirm", ui, wet=0.22, tail_s=0.16)

    return results


def verify_wav_and_budget(files: Sequence[tuple[Path, int]]) -> None:
    total = 0
    for path, size in files:
        raw = path.read_bytes()
        if len(raw) < 44 or raw[:4] != b"RIFF" or raw[8:12] != b"WAVE":
            raise RuntimeError(f"Invalid WAV header in {path}")
        with wave.open(str(path), "rb") as wf:
            if wf.getnchannels() != 1 or wf.getsampwidth() != 2 or wf.getframerate() != SR:
                raise RuntimeError(
                    f"Unexpected WAV format in {path}: ch={wf.getnchannels()} sw={wf.getsampwidth()} sr={wf.getframerate()}"
                )
        total += size
    mb = total / (1024 * 1024)
    print(f"[AUDIO VERIFY] {len(files)} WAV files, total = {total:,} bytes ({mb:.2f} MB / 6.50 MB cap)")
    if total > MAX_TOTAL_BYTES:
        raise RuntimeError(f"Audio bundle exceeded 6.5 MB cap: {total:,} bytes")


def main() -> None:
    print("=== AFTERGLOW V4.0 OFFLINE CATHEDRAL AUDIO SYNTHESIS ===")
    AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    bgm = generate_all_bgm()
    sfx = generate_all_sfx()
    all_files = [*bgm, *sfx]
    for p, sz in all_files:
        print(f"  [WAV] {p.relative_to(ROOT)} ({sz:,} bytes)")
    verify_wav_and_budget(all_files)
    print("[AUDIO OK] All 10 seamless BGM stems + 16 layered SFX WAVs synthesized.")


if __name__ == "__main__":
    main()
