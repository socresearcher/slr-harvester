#!/usr/bin/env python3
"""
SLR Harvester Web — optional local server on http://localhost:8765.

Serves the app as static files, to this computer only. Needed for the offline
start (service worker) and for the natural read-aloud voices, which do not work
when index.html is opened as a file.
"""

import http.server
import os
import posixpath
import urllib.parse

PORT = 8765

# Only the app's own files are served. The folder may also hold a local
# workspace or slr_config.json with an API key; those must not be readable
# through this server.
PUBLIC_FILES = {'/', '/index.html', '/favicon.svg', '/manifest.webmanifest', '/sw.js'}
PUBLIC_DIRS = ('/css/', '/js/', '/tests/')


class Handler(http.server.SimpleHTTPRequestHandler):

    def do_GET(self):
        if self._is_public():
            super().do_GET()
        else:
            self.send_error(404)

    def do_HEAD(self):
        if self._is_public():
            super().do_HEAD()
        else:
            self.send_error(404)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')   # always check for a newer file
        super().end_headers()

    def _is_public(self):
        path = posixpath.normpath(urllib.parse.unquote(self.path.split('?')[0].split('#')[0]).replace('\\', '/'))
        path = '/' + path.lstrip('/')
        return path in PUBLIC_FILES or path.startswith(PUBLIC_DIRS)

    def log_message(self, fmt, *args):
        pass


if __name__ == '__main__':
    os.chdir(os.path.dirname(os.path.abspath(__file__)))
    with http.server.ThreadingHTTPServer(('127.0.0.1', PORT), Handler) as httpd:
        print(f'SLR Harvester Web  ->  http://localhost:{PORT}')
        print('Press Ctrl+C to stop.\n')
        httpd.serve_forever()
