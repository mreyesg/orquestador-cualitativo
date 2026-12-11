"""Transcripción local con faster-whisper (REQ-092). Uso: python -I faster_whisper_transcribe.py <audio> [modelo]

Escribe en stdout un JSON [{"start": s, "end": s, "text": "..."}]. No envía datos fuera del equipo,
pero faster-whisper descarga el modelo la primera vez si no está en caché: eso requiere autorización
de la persona usuaria (CLAUDE.md, modelos de más de 500 MB).
"""
import json
import sys

from faster_whisper import WhisperModel


def main() -> None:
    audio = sys.argv[1]
    model_name = sys.argv[2] if len(sys.argv) > 2 else "small"
    model = WhisperModel(model_name, device="cpu", compute_type="int8")
    segments, _info = model.transcribe(audio, vad_filter=True)
    out = [{"start": s.start, "end": s.end, "text": s.text} for s in segments]
    sys.stdout.write(json.dumps(out, ensure_ascii=False))


if __name__ == "__main__":
    main()
