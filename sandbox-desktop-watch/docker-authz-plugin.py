# Docker authorization plugin for the proof: when /tmp/oc-up/deny exists, it denies container inspection.
import http.server, json, os, base64, socketserver
S="/run/docker/plugins/example-policy.sock"
class H(http.server.BaseHTTPRequestHandler):
    def address_string(self): return "unix"
    def log_message(self,*a): pass
    def do_POST(self):
        b=self.rfile.read(int(self.headers.get("Content-Length",0))); p=self.path
        if p=="/Plugin.Activate": r={"Implements":["authz"]}
        else:
            u=json.loads(b or b"{}").get("RequestUri",""); d=os.path.exists("/tmp/oc-up/deny") and "/containers/" in u and "/json" in u and "containers/json" not in u and p.endswith("AuthZReq")
            r={"Allow":not d,"Msg":"container inspection is not allowed" if d else ""}
        o=json.dumps(r).encode(); self.send_response(200); self.send_header("Content-Type","application/vnd.docker.plugins.v1+json"); self.send_header("Content-Length",str(len(o))); self.end_headers(); self.wfile.write(o)
class U(socketserver.ThreadingMixIn,socketserver.UnixStreamServer): daemon_threads=True
os.makedirs(os.path.dirname(S),exist_ok=True)
if os.path.exists(S): os.unlink(S)
U(S,H).serve_forever()
