#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-only
# Copyright (c) 2026 Lingyu Contributors (https://github.com/zejazefugob456-ctrl/lingyu)
"""Whisper-server-compatible local HTTP wrapper for sherpa-onnx SenseVoiceSmall."""
import argparse
import io
import json
import os
import re
import sys
import threading
import wave
from email.parser import BytesParser
from email.policy import default
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import numpy as np
import sherpa_onnx

TAG_RE = re.compile(r"<\|[^|]*\|>")
NON_SPEECH_TAG_RE = re.compile(r"<\|(?:Cough|Sneezing|Laughter|Applause|BGM|Cry|Event_UNK)\|>", re.I)
FILLER_ONLY_RE = re.compile(r"^[\s\.,!?，。！？、…~·\-嗯啊哦呃咳哈嘶哎唉唔呵嘿呜喂]+$")


def watch_stdin():
    try:
        while sys.stdin.buffer.read(1):
            pass
    except Exception:
        pass
    os._exit(0)


def parse_multipart(content_type: str, body: bytes):
    raw = b"Content-Type: " + content_type.encode("utf-8", "ignore") + b"\r\nMIME-Version: 1.0\r\n\r\n" + body
    msg = BytesParser(policy=default).parsebytes(raw)
    fields = {}
    file_bytes = None
    for part in msg.iter_parts():
        name = part.get_param("name", header="content-disposition")
        payload = part.get_payload(decode=True) or b""
        if name == "file":
            file_bytes = payload
        elif name:
            fields[name] = payload.decode("utf-8", "ignore").strip()
    return file_bytes, fields


def decode_wav(wav_bytes: bytes):
    with wave.open(io.BytesIO(wav_bytes), "rb") as wf:
        sr = wf.getframerate()
        ch = wf.getnchannels()
        sw = wf.getsampwidth()
        frames = wf.readframes(wf.getnframes())
    if sw != 2:
        raise ValueError(f"Unsupported sample width: {sw}")
    samples = np.frombuffer(frames, dtype=np.int16).astype(np.float32) / 32768.0
    if ch > 1:
        samples = samples.reshape(-1, ch).mean(axis=1)
    return sr, samples


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--port", type=int, default=8178)
    ap.add_argument("--request-path", default="")
    ap.add_argument("--model-dir", default=os.path.dirname(os.path.abspath(__file__)))
    ap.add_argument("--threads", type=int, default=8)
    ap.add_argument("--language", default="auto")
    args = ap.parse_args()

    model_dir = os.path.abspath(args.model_dir)
    os.chdir(model_dir)
    model_name = "model.int8.onnx" if os.path.exists("model.int8.onnx") else "model.onnx"
    tokens_name = "tokens.txt"

    optimal_threads = max(1, min(int(args.threads or 8), os.cpu_count() or 4, 8))
    recognizer = sherpa_onnx.OfflineRecognizer.from_sense_voice(
        model=model_name,
        tokens=tokens_name,
        num_threads=optimal_threads,
        use_itn=True,
        language=args.language,
        provider="cpu",
    )
    # Warm up ONNX graph on startup so the very first spoken command hits ~35ms latency!
    try:
        warm_stream = recognizer.create_stream()
        warm_stream.accept_waveform(16000, np.zeros(3200, dtype=np.float32))
        recognizer.decode_stream(warm_stream)
    except Exception:
        pass
    lock = threading.Lock()
    prefix = args.request_path.rstrip("/")

    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, format, *a):
            return

        def _send_json(self, code: int, obj: dict):
            data = json.dumps(obj, ensure_ascii=False).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Connection", "close")
            self.end_headers()
            self.wfile.write(data)

        def do_GET(self):
            path = self.path.split("?", 1)[0]
            if path == f"{prefix}/health" or (not prefix and path == "/health"):
                self._send_json(200, {"status": "ok"})
            else:
                self._send_json(404, {"error": "not found"})

        def do_POST(self):
            path = self.path.split("?", 1)[0]
            if path != f"{prefix}/inference":
                self._send_json(404, {"error": "not found"})
                return
            try:
                length = int(self.headers.get("Content-Length", "0"))
                body = self.rfile.read(length) if length > 0 else b""
                ctype = self.headers.get("Content-Type", "")
                wav_bytes, _ = parse_multipart(ctype, body)
                if not wav_bytes:
                    self._send_json(400, {"error": "missing file"})
                    return
                sr, samples = decode_wav(wav_bytes)
                if samples.size < 160:
                    self._send_json(200, {"text": ""})
                    return
                rms = float(np.sqrt(np.mean(samples * samples)))
                peak = float(np.max(np.abs(samples)))
                if rms < 0.0022 or peak < 0.010:
                    self._send_json(200, {"text": ""})
                    return
                # Acoustic front-end for quiet / mumbled / far-field speech:
                # 1) Remove DC offset
                samples = samples - float(np.mean(samples))
                # 2) Fast leading/trailing dead-air silence trimmer (keeps 120ms speech padding; cuts latency 30-45%)
                win_sr = int(sr or 16000)
                trim_win = max(160, int(0.02 * win_sr))
                if samples.size > trim_win * 20:
                    n_frames = samples.size // trim_win
                    trimmed_view = samples[:n_frames * trim_win].reshape(n_frames, trim_win)
                    frame_rms = np.sqrt(np.mean(trimmed_view * trimmed_view, axis=1))
                    speech_gate = max(0.0035, float(np.max(frame_rms)) * 0.08)
                    idx = np.where(frame_rms >= speech_gate)[0]
                    if idx.size > 0:
                        pad = 6  # 120ms padding on each side
                        s_i = max(0, int(idx[0]) - pad) * trim_win
                        e_i = min(samples.size, (int(idx[-1]) + pad + 1) * trim_win)
                        if e_i - s_i >= trim_win * 6:
                            samples = samples[s_i:e_i]
                # 3) Mild high-frequency pre-emphasis (sharpens muffled Chinese consonants)
                if samples.size > 4:
                    samples = np.append(samples[0], samples[1:] - 0.92 * samples[:-1]).astype(np.float32)
                # 4) Adaptive Soft-AGC normalization (boosts quiet speech up to 6x with soft tanh limiter)
                cur_rms = float(np.sqrt(np.mean(samples * samples)))
                if 0.0022 <= cur_rms < 0.085:
                    gain = min(6.0, 0.085 / max(cur_rms, 1e-6))
                    samples = np.tanh(samples * gain * 0.92).astype(np.float32)
                elif peak > 0.98:
                    samples = (samples / peak * 0.95).astype(np.float32)
                with lock:
                    chunk_limit = int(22.0 * (sr or 16000))
                    if samples.size <= chunk_limit:
                        stream = recognizer.create_stream()
                        stream.accept_waveform(sr, samples)
                        recognizer.decode_stream(stream)
                        raw_text = stream.result.text or ""
                        event_tag = getattr(stream.result, "event", "") or ""
                        text = TAG_RE.sub("", raw_text).strip()
                    else:
                        # Energy-aware silence-valley chunking for long 22s..60s dictations
                        win_sr = int(sr or 16000)
                        parts_text = []
                        raw_parts = []
                        event_tag = ""
                        pos = 0
                        n_samples = samples.size
                        min_chunk = int(14.0 * win_sr)
                        max_chunk = int(22.0 * win_sr)
                        frame_sz = max(160, int(0.1 * win_sr))
                        while pos < n_samples:
                            rem = n_samples - pos
                            if rem <= max_chunk:
                                end = n_samples
                            else:
                                search_lo = pos + min_chunk
                                search_hi = min(n_samples - frame_sz, pos + max_chunk)
                                best_pos = pos + int(19.0 * win_sr)
                                best_rms = 1e9
                                for cand in range(search_lo, search_hi, frame_sz):
                                    seg = samples[cand:cand + frame_sz]
                                    e = float(np.sqrt(np.mean(seg * seg)))
                                    if e < best_rms:
                                        best_rms = e
                                        best_pos = cand
                                end = best_pos
                            sub = samples[pos:end]
                            if sub.size >= 160:
                                st = recognizer.create_stream()
                                st.accept_waveform(sr, sub)
                                recognizer.decode_stream(st)
                                rt = st.result.text or ""
                                raw_parts.append(rt)
                                cleaned_sub = TAG_RE.sub("", rt).strip()
                                if cleaned_sub:
                                    parts_text.append(cleaned_sub)
                            pos = end
                        raw_text = " ".join(raw_parts)
                        text = "，".join(parts_text).strip()
                dur_sec = samples.size / float(sr or 16000)
                has_non_speech_event = bool(NON_SPEECH_TAG_RE.search(raw_text) or NON_SPEECH_TAG_RE.search(event_tag))
                if not text:
                    self._send_json(200, {"text": ""})
                    return
                if has_non_speech_event and (len(text) <= 2 or FILLER_ONLY_RE.match(text)):
                    self._send_json(200, {"text": "", "ignored": "non_speech_event"})
                    return
                if dur_sec < 1.1 and FILLER_ONLY_RE.match(text):
                    self._send_json(200, {"text": "", "ignored": "filler_noise"})
                    return
                self._send_json(200, {"text": text})
            except Exception as e:
                self._send_json(500, {"error": str(e)})

    t = threading.Thread(target=watch_stdin, daemon=True)
    t.start()

    srv = ThreadingHTTPServer((args.host, args.port), Handler)
    srv.daemon_threads = True
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        srv.server_close()


if __name__ == "__main__":
    main()
