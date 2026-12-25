#!/usr/bin/env python3
import http.server
import socketserver
import os

PORT = 4400
os.chdir(os.path.dirname(os.path.abspath(__file__)))

class CORSHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "*")
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(200)
        self.end_headers()

with socketserver.TCPServer(("127.0.0.1", PORT), CORSHandler) as httpd:
    print(f"Penpot plugin ready at: http://localhost:{PORT}/manifest.json", flush=True)
    httpd.serve_forever()
