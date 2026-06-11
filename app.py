from __future__ import annotations

import json
import mimetypes
import random
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"
TEMPLATE_DIR = BASE_DIR / "templates"
SESSION_DIR = BASE_DIR / "sessions"
SESSION_DIR.mkdir(exist_ok=True)


SOUND_SOURCE_CATALOG: list[dict[str, Any]] = [
    {"type": "microphone", "label": "Mic", "color": "#38bdf8", "radius": 28},
    {"type": "sampler", "label": "Sampler", "color": "#c084fc", "radius": 30},
    {"type": "synth", "label": "Synth", "color": "#f59e0b", "radius": 32},
    {"type": "mixer", "label": "Mixer", "color": "#22c55e", "radius": 30},
    {"type": "fx", "label": "FX", "color": "#f97316", "radius": 28},
    {"type": "speaker", "label": "Speaker", "color": "#ef4444", "radius": 30},
    {"type": "drum_machine", "label": "Drum", "color": "#e879f9", "radius": 30},
    {"type": "recorder", "label": "Recorder", "color": "#14b8a6", "radius": 28},
]


def _make_node(*, node_type: str, label: str, x: float, y: float, color: str, radius: int = 30) -> dict[str, Any]:
    return {
        "id": str(uuid.uuid4()),
        "author": "ai",
        "type": node_type,
        "label": label,
        "x": round(x, 2),
        "y": round(y, 2),
        "radius": radius,
        "color": color,
        "deleted": False,
    }


def _make_edge(from_id: str, to_id: str) -> dict[str, Any]:
    return {
        "id": str(uuid.uuid4()),
        "author": "ai",
        "from": from_id,
        "to": to_id,
        "deleted": False,
    }


def _node_center(nodes: list[dict[str, Any]]) -> tuple[float, float]:
    active = [n for n in nodes if not n.get("deleted")]
    if not active:
        return 300.0, 220.0
    return (
        sum(float(n["x"]) for n in active) / len(active),
        sum(float(n["y"]) for n in active) / len(active),
    )


def generate_ai_completion(payload: dict[str, Any]) -> dict[str, list[dict[str, Any]]]:
    nodes = payload.get("nodes", [])
    edges = payload.get("edges", [])
    user_nodes = [n for n in nodes if n.get("author") == "user_pre_ai" and not n.get("deleted")]
    active_edges = [e for e in edges if not e.get("deleted")]

    rng = random.Random(int(payload.get("seed", 1)))
    ai_nodes: list[dict[str, Any]] = []
    ai_edges: list[dict[str, Any]] = []

    if not user_nodes:
        mic = _make_node(node_type="microphone", label="Mic", x=250, y=220, color="#38bdf8", radius=28)
        mixer = _make_node(node_type="mixer", label="Mixer", x=420, y=220, color="#22c55e", radius=30)
        speaker = _make_node(node_type="speaker", label="Speaker", x=610, y=220, color="#ef4444", radius=30)
        ai_nodes.extend([mic, mixer, speaker])
        ai_edges.extend([_make_edge(mic["id"], mixer["id"]), _make_edge(mixer["id"], speaker["id"])])
        return {"ai_nodes": ai_nodes, "ai_edges": ai_edges}

    cx, cy = _node_center(user_nodes)
    existing_types = {str(n.get("type", "")) for n in user_nodes}
    existing_ids = [str(n["id"]) for n in user_nodes]
    connected_targets = {str(e["to"]) for e in active_edges}
    connected_sources = {str(e["from"]) for e in active_edges}

    def add_missing(node_type: str, label: str, color: str, dx: float, dy: float, radius: int = 30) -> dict[str, Any]:
        node = _make_node(node_type=node_type, label=label, x=cx + dx, y=cy + dy, color=color, radius=radius)
        ai_nodes.append(node)
        return node

    mixer_node: dict[str, Any] | None = None
    speaker_node: dict[str, Any] | None = None
    recorder_node: dict[str, Any] | None = None

    if "mixer" not in existing_types:
        mixer_node = add_missing("mixer", "Mixer", "#22c55e", 150, 0, 30)

    if "speaker" not in existing_types:
        speaker_node = add_missing("speaker", "Speaker", "#ef4444", 300, 40, 30)

    if len(user_nodes) >= 2 and "recorder" not in existing_types:
        recorder_node = add_missing("recorder", "Recorder", "#14b8a6", 300, -70, 28)

    if len(user_nodes) == 1 and not speaker_node:
        speaker_node = add_missing("speaker", "Speaker", "#ef4444", 180, 0, 30)

    if len(user_nodes) <= 2 and "fx" not in existing_types and rng.random() > 0.35:
        fx = add_missing("fx", "FX", "#f97316", 60, 110, 28)
        upstream = existing_ids[0]
        ai_edges.append(_make_edge(upstream, fx["id"]))
        if mixer_node:
            ai_edges.append(_make_edge(fx["id"], mixer_node["id"]))

    all_active_nodes = {str(n["id"]): n for n in user_nodes}
    for n in ai_nodes:
        all_active_nodes[str(n["id"])] = n

    def first_existing_by_type(node_type: str) -> dict[str, Any] | None:
        for n in user_nodes:
            if n.get("type") == node_type:
                return n
        return None

    mixer_existing = mixer_node or first_existing_by_type("mixer")
    speaker_existing = speaker_node or first_existing_by_type("speaker")

    sources = [n for n in user_nodes if n.get("type") not in {"mixer", "speaker", "recorder"}]
    if not sources:
        sources = user_nodes[:]

    if mixer_existing:
        for source in sources[:3]:
            if str(source["id"]) not in connected_sources:
                ai_edges.append(_make_edge(str(source["id"]), str(mixer_existing["id"])))

    if mixer_existing and speaker_existing:
        already = any(str(e["from"]) == str(mixer_existing["id"]) and str(e["to"]) == str(speaker_existing["id"]) for e in active_edges)
        if not already:
            ai_edges.append(_make_edge(str(mixer_existing["id"]), str(speaker_existing["id"])))

    if mixer_existing and recorder_node:
        ai_edges.append(_make_edge(str(mixer_existing["id"]), str(recorder_node["id"])))

    return {"ai_nodes": ai_nodes, "ai_edges": ai_edges}


class AppHandler(BaseHTTPRequestHandler):
    def _send_bytes(self, content: bytes, content_type: str = "text/plain; charset=utf-8", status: int = 200) -> None:
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(content)))
        self.end_headers()
        self.wfile.write(content)

    def _serve_file(self, path: Path) -> None:
        if not path.exists() or not path.is_file():
            self._send_bytes(b"Not found", status=404)
            return
        mime, _ = mimetypes.guess_type(str(path))
        self._send_bytes(path.read_bytes(), content_type=mime or "application/octet-stream")

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path

        if path == "/":
            return self._serve_file(TEMPLATE_DIR / "index.html")
        if path.startswith("/static/"):
            rel = path.replace("/static/", "", 1)
            return self._serve_file(STATIC_DIR / rel)

        self._send_bytes(b"Not found", status=404)

    def do_POST(self) -> None:
        parsed = urlparse(self.path)
        content_length = int(self.headers.get("Content-Length", "0"))
        raw = self.rfile.read(content_length)
        try:
            payload = json.loads(raw.decode("utf-8") or "{}")
        except json.JSONDecodeError:
            return self._send_bytes(json.dumps({"error": "Invalid JSON"}).encode("utf-8"), "application/json", 400)

        if parsed.path == "/api/complete":
            ai_graph = generate_ai_completion(payload)
            return self._send_bytes(json.dumps(ai_graph).encode("utf-8"), "application/json")

        if parsed.path == "/api/save":
            session_id = payload.get("session_id") or str(uuid.uuid4())
            data_path = SESSION_DIR / f"{session_id}.json"
            data_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
            return self._send_bytes(
                json.dumps({"ok": True, "session_id": session_id, "path": data_path.name}).encode("utf-8"),
                "application/json",
            )

        self._send_bytes(json.dumps({"error": "Not found"}).encode("utf-8"), "application/json", 404)


def run(host: str = "127.0.0.1", port: int = 8000) -> None:
    server = ThreadingHTTPServer((host, port), AppHandler)
    print(f"Serving on http://{host}:{port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping server.")
    finally:
        server.server_close()


if __name__ == "__main__":
    run()
