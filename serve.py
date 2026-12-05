#!/usr/bin/env python3
"""Serve the app on this machine and to devices on the same network.

    python3 serve.py                    # prints the address, for example http://localhost:8090/WeaveAid/
    python3 serve.py --port 9000

It serves the folder that holds this app's folder, so the app sits under its folder name as it does on GitHub Pages.
The app needs nothing outside its own folder. The server sends the two headers that let the solver of Model use its
threads (the page is "cross-origin isolated") and tells the browser not to keep old copies of the files, so a changed
icon or module shows on the next reload. On GitHub Pages, which cannot send headers, coi-sw.js does that job.
WebGPU needs a secure context: http://localhost counts, http://192.168.x.x does not, so a phone or an iPad on the
Wi-Fi gets the CPU solvers over plain http.
"""
import argparse
import http.server
import os
import socket

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)                                         # the folder above: the app is served under its folder name


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.js': 'text/javascript', '.mjs': 'text/javascript',
                      '.lshc': 'application/octet-stream', '.wasm': 'application/wasm', '.json': 'application/json', '.svg': 'image/svg+xml'}

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Cross-Origin-Opener-Policy', 'same-origin')
        self.send_header('Cross-Origin-Embedder-Policy', 'credentialless')
        super().end_headers()

    def log_message(self, fmt, *args):
        line = fmt % args
        if ' 200 ' in line or ' 304 ' in line:
            return
        super().log_message(fmt, *args)


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--port', type=int, default=8090)
    a = ap.parse_args()
    os.chdir(ROOT)
    srv = http.server.ThreadingHTTPServer(('', a.port), Handler)
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM); s.connect(('10.255.255.255', 1)); lan = s.getsockname()[0]; s.close()
    except OSError:
        lan = None
    name = os.path.basename(HERE)
    print(f'Weave: http://localhost:{a.port}/{name}/' + (f'   ·   other devices: http://{lan}:{a.port}/{name}/' if lan else ''))
    print(f'icons: http://localhost:{a.port}/{name}/icons/   ·   readme: http://localhost:{a.port}/{name}/readme.html   ·   Ctrl-C stops')
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == '__main__':
    main()
