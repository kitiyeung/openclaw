# Deterministic OpenAI-compatible stub: "OPEN-PAGE <url>" makes one browser open call, then a short reply.
import json, re, sys, time, uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
LOG = open(sys.argv[2], "a")
def text_of(m):
    c = m.get("content")
    if isinstance(c, list):
        return " ".join(p.get("text", "") for p in c if isinstance(p, dict))
    return c or ""
def decide(msgs):
    # Everything after the last finished assistant reply belongs to the current turn.
    done = [i for i, m in enumerate(msgs) if m.get("role") == "assistant" and not m.get("tool_calls")]
    turn = msgs[done[-1] + 1:] if done else msgs
    last = " ".join(text_of(m) for m in turn if m.get("role") == "user")
    called = any(m.get("role") == "assistant" and m.get("tool_calls") for m in turn)
    m = re.search(r"OPEN-PAGE (\S+)", last)
    if m and not called:
        return ("tool", "browser", {"action": "open", "target": "sandbox", "url": m.group(1)})
    return ("text", "done")
class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        body = json.dumps({"data": [{"id": "stub", "object": "model"}]}).encode()
        self.send_response(200); self.send_header("content-type", "application/json"); self.end_headers(); self.wfile.write(body)
    def do_POST(self):
        req = json.loads(self.rfile.read(int(self.headers["content-length"])))
        d = decide(req.get("messages", []))
        LOG.write(json.dumps({"t": time.time(), "decision": d[:2], "tools": [t["function"]["name"] for t in req.get("tools", [])][:80]}) + "\n"); LOG.flush()
        cid = "chatcmpl-" + uuid.uuid4().hex
        if d[0] == "tool":
            tc = {"id": "call_" + uuid.uuid4().hex[:12], "type": "function", "function": {"name": d[1], "arguments": json.dumps(d[2])}}
            msg = {"role": "assistant", "content": None, "tool_calls": [tc]}; finish = "tool_calls"
        else:
            msg = {"role": "assistant", "content": d[1]}; finish = "stop"
        usage = {"prompt_tokens": 10, "completion_tokens": 5, "total_tokens": 15}
        if req.get("stream"):
            self.send_response(200); self.send_header("content-type", "text/event-stream"); self.end_headers()
            delta = {"role": "assistant"}
            if d[0] == "tool": delta["tool_calls"] = [{"index": 0, **msg["tool_calls"][0]}]
            else: delta["content"] = d[1]
            for ch in ({"id": cid, "object": "chat.completion.chunk", "created": int(time.time()), "model": req.get("model"), "choices": [{"index": 0, "delta": delta, "finish_reason": None}]},
                       {"id": cid, "object": "chat.completion.chunk", "created": int(time.time()), "model": req.get("model"), "choices": [{"index": 0, "delta": {}, "finish_reason": finish}], "usage": usage}):
                self.wfile.write(b"data: " + json.dumps(ch).encode() + b"\n\n")
            self.wfile.write(b"data: [DONE]\n\n"); self.wfile.flush()
        else:
            body = json.dumps({"id": cid, "object": "chat.completion", "created": int(time.time()), "model": req.get("model"), "choices": [{"index": 0, "message": msg, "finish_reason": finish}], "usage": usage}).encode()
            self.send_response(200); self.send_header("content-type", "application/json"); self.end_headers(); self.wfile.write(body)
ThreadingHTTPServer(("0.0.0.0", int(sys.argv[1])), H).serve_forever()
