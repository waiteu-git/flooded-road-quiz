#!/usr/bin/env python3
# 確認用の静的サーバー（127.0.0.1 だけ）。毎回新しい版を配るよう、キャッシュさせない
# 使い方: python3 tools/serve.py <port> <directory>
import sys, functools, http.server

class NoStore(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

port, directory = int(sys.argv[1]), sys.argv[2]
http.server.ThreadingHTTPServer(('127.0.0.1', port), functools.partial(NoStore, directory=directory)).serve_forever()
