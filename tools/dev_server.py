#!/usr/bin/env python3
"""
ssochuz · máy chủ xem thử trên máy
================================================================
Cloudflare Pages có 3 thứ mà `python3 -m http.server` không có:
  1. Phục vụ URL sạch, không cần đuôi `.html`   (/admin  →  admin.html)
  2. TỰ BỎ đuôi `.html` bằng chuyển hướng 308    (/admin.html  →  /admin)
     ← chính điều này, ghép với `_redirects` trỏ về tệp `.html`, tạo ra vòng lặp
       ERR_TOO_MANY_REDIRECTS từng làm chết trang truyện
  3. Đọc file `_redirects` để viết lại đường dẫn (/truyen/<slug>/ → trang truyện)

Script này mô phỏng đúng 3 điều đó để bạn xem thử y như bản thật, và tự đếm số
lần nhảy: nếu `_redirects` tạo vòng lặp thì server trả 508 kèm đường đi, thay vì
để trình duyệt treo "redirected you too many times" như bản deploy.

    python3 tools/dev_server.py                 # mở http://localhost:8080
    python3 tools/dev_server.py --port 9000
    python3 tools/dev_server.py --api           # gọi thẳng Worker thật (cần mạng)
    python3 tools/dev_server.py --api https://chuseoz-cms.xxx.workers.dev

Mặc định server TẮT Worker (window.CZ_API='') để trang chạy hoàn toàn bằng dữ
liệu tĩnh trong /data — đúng tình huống khi bạn chưa nối KV.
"""
import argparse
import gzip
import hashlib
import json
import os
import posixpath
import re
import sys
import urllib.parse
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def make_output_safe():
    """Dung de may chu xem thu chet vi mot ky tu tieng Viet.

    Tren Windows, stdout/stderr dung bang ma cu cua he thong (cp1258 cho
    tieng Viet, cp437/cp1252 cho ban khac) chu khong phai UTF-8. Bang ma do
    thieu ky tu co trong cac dong thong bao duoi day (dau cham giua, mui
    ten, hoac chu co dau) nen print() nem UnicodeEncodeError va may chu tat
    ngay khi khoi dong, kem traceback kho hieu -- trong khi loi that chi la
    "man hinh khong in duoc ky tu nay".

    Ham nay KHONG doi bang ma (chu Viet van hien dung neu bang ma co), chi
    doi cach xu ly ky tu khong bieu dien duoc tu "nem loi" thanh "thay bang
    ?". Python < 3.7 khong co reconfigure thi bo qua -- ban cu van chay nhu
    truoc.
    """
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(errors='replace')
        except (AttributeError, ValueError, OSError):
            pass

#: đuôi tệp nén được (mọi thứ trình duyệt đọc dạng chữ) — giống cách Pages nén
GZIP_EXT = ('.html', '.css', '.js', '.mjs', '.json', '.webmanifest',
            '.svg', '.txt', '.xml', '.rss', '.md')

MIME = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
    '.webp': 'image/webp', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8',
    '.xml': 'application/xml; charset=utf-8', '.md': 'text/markdown; charset=utf-8',
    '.woff2': 'font/woff2', '.csv': 'text/csv; charset=utf-8',
}


def load_redirects():
    """Đọc _redirects của Cloudflare Pages:  <từ>  <đến>  [mã]"""
    rules = []
    path = os.path.join(ROOT, '_redirects')
    if not os.path.exists(path):
        return rules
    with open(path, encoding='utf-8') as f:
        for line in f:
            line = line.split('#')[0].strip()
            if not line:
                continue
            parts = line.split()
            if len(parts) < 2:
                continue
            src, dst = parts[0], parts[1]
            status = parts[2] if len(parts) > 2 else '302'
            rules.append((src, dst, status))
    return rules


def audit_redirects(rules):
    """Soi `_redirects` NGAY KHI KHỞI ĐỘNG: luật nào sẽ thành vòng lặp trên Pages.

    Cloudflare Pages tự bỏ đuôi `.html` bằng 308, nên đích của luật 200 mà là tệp
    `.html` thì URL sạch của nó rất dễ khớp ngược lại một luật khác → lặp vô hạn
    (trình duyệt báo ERR_TOO_MANY_REDIRECTS). Đây chính là lỗi từng làm chết
    trang truyện:  /truyen/* → /truyen.html → 308 → /truyen → /truyen.html → …
    """
    def matches(src, path):
        if '*' in src:
            head, _, tail = src.partition('*')
            return path.startswith(head) and path.endswith(tail)
        return src == path

    bad = []
    for src, dst, status in rules:
        d = urllib.parse.urlsplit(dst).path
        if status == '200' and re.search(r'\.html?$', d, re.I):
            clean = re.sub(r'\.html?$', '', d, flags=re.I)
            again = next((s for s, _, _ in rules if matches(s, clean)), None)
            bad.append('%s → %s %s: đích là tệp .html nên Pages sẽ 308 về %s%s'
                       % (src, dst, status, clean,
                          (' — mà %s lại khớp luật "%s" ⇒ VÒNG LẶP' % (clean, again)) if again else '')
                       + '  |  sửa thành: %s %s %s' % (src, clean, status))
    return bad


class Handler(SimpleHTTPRequestHandler):
    rules = []
    api = None            # None = tắt Worker, '' = tắt, 'URL' = dùng
    quiet = False

    def log_message(self, fmt, *args):
        if not self.quiet:
            sys.stderr.write('  %s\n' % (fmt % args))

    # ---------- tìm file thật trên đĩa ----------
    def find_file(self, url_path):
        """Tìm tệp thật cho một đường dẫn URL, theo đúng thứ tự của Cloudflare Pages
        (html_handling = auto-trailing-slash):

            /thu-muc/   → thu-muc/index.html
            /ten        → ten.html      (kể cả khi CÓ thư mục "ten" nhưng trong đó
                                         không có index.html — đúng ca của /truyen:
                                         truyen.html nằm cạnh thư mục truyen/ chứa
                                         các trang truyện con)
            /ten        → ten           (tệp không có đuôi)
            /ten        → ten/index.html

        Thiếu nhánh thứ hai nên `/truyen` từng trả 404 dù `truyen.html` có sẵn.
        """
        p = urllib.parse.unquote(url_path)
        p = posixpath.normpath(p).lstrip('/')
        if p in ('', '.'):
            p = 'index.html'
        full = os.path.join(ROOT, p)
        if os.path.isdir(full):
            for cand in ('index.html', 'index.htm'):
                if os.path.exists(os.path.join(full, cand)):
                    return os.path.join(full, cand), p.rstrip('/') + '/' + cand
            # Thư mục không có index.html: Pages vẫn thử "ten.html" trước khi bỏ cuộc
            if not os.path.splitext(p.rstrip('/'))[1] and os.path.isfile(full.rstrip('/') + '.html'):
                return full.rstrip('/') + '.html', p.rstrip('/') + '.html'
            return None, None
        if os.path.isfile(full):
            return full, p
        # Cloudflare Pages: /admin  →  admin.html
        if not os.path.splitext(p)[1] and os.path.isfile(full + '.html'):
            return full + '.html', p + '.html'
        if os.path.isfile(full + '/index.html'):
            return full + '/index.html', p + '/index.html'
        return None, None

    def rule_src_for(self, url_path):
        """Luật NGUỒN khớp `url_path` — dùng để kiểm đích 200 có nằm dưới tiền tố của
        chính luật hay không (cái bẫy làm /the-loai/ lặp vô hạn ngày 10/12/2026)."""
        for src, _dst, _st in self.rules:
            if '*' in src:
                head, _, tail = src.partition('*')
                if url_path.startswith(head) and url_path.endswith(tail):
                    return src
            elif src == url_path:
                return src
        return None

    def rewrite(self, url_path):
        """Áp dụng _redirects. Trả về (đường_dẫn_mới, mã) hoặc (None, 0)."""
        for src, dst, status in self.rules:
            if '*' in src:
                head, _, tail = src.partition('*')
                if url_path.startswith(head) and url_path.endswith(tail):
                    mid = url_path[len(head):len(url_path) - len(tail) if tail else None]
                    out = dst.replace(':splat', mid)
                    return out, status
            elif src == url_path:
                return dst, status
        return None, 0

    #: 10/12/2026 — BỎ "alias cả thư mục" (bản 1.26.2). Nó giả lập một thứ Cloudflare
    #: Pages KHÔNG làm: đích 200 trỏ vào thư mục thì lại khớp chính luật splat ⇒
    #: Pages lặp vô hạn ⇒ 500. Chính lớp giả lập này đã CHE lỗi ấy khi kiểm trên máy
    #: (máy xanh, trang thật ERR_TOO_MANY_REDIRECTS). Nay đích phải là TỆP GỐC có
    #: địa chỉ sạch (`/the-loai-thu-muc`), và máy chủ kiểm đúng như Pages: đích nằm
    #: dưới tiền tố của luật ⇒ COI LÀ VÒNG LẶP, trả 508 kèm lời giải thích.

    def html_clean(self, url_path):
        """Cloudflare Pages (html_handling = auto-trailing-slash) TỰ đổi đường dẫn:

             /foo.html        → /foo      (308, bỏ đuôi .html)
             /foo/index.html  → /foo/     (308)
             /foo/            → /foo      (307, nếu foo là TỆP chứ không phải thư mục)

        Đây chính là mấu chốt của lỗi ERR_TOO_MANY_REDIRECTS từng làm chết trang
        truyện: _redirects proxy về "/truyen.html" thì Pages 308 sang "/truyen",
        mà "/truyen" lại proxy về "/truyen.html" — cứ thế lặp vô hạn.
        Trả về đường dẫn chuẩn, hoặc None nếu đường dẫn đã chuẩn rồi.
        """
        if url_path in ('', '/'):
            return None
        if re.search(r'/index\.html?$', url_path, re.I):
            return re.sub(r'/index\.html?$', '/', url_path, flags=re.I)
        if re.search(r'\.html?$', url_path, re.I):
            return re.sub(r'\.html?$', '', url_path, flags=re.I)
        if url_path.endswith('/') and len(url_path) > 1:
            bare = url_path.rstrip('/')
            if not os.path.isdir(os.path.join(ROOT, bare.lstrip('/'))):
                return bare
        return None

    # ---------------------------------------------------------------- mockup
    # CHỈ TRÊN MÁY: mở thẳng file trong /docs/mockups/ để soi mockup cho tiện.
    # Bản thật KHÔNG mở đường này — `_redirects` có luật `/docs/*  /  301` và
    # tools/check_secrets.js canh đúng luật đó, nên tài liệu nội bộ vẫn kín.
    MOCKUP_PREFIX = '/docs/mockups/'

    def serve_mockup(self, url_path):
        """Trả (kind, ...) giống route(): mở tệp thật, không qua _redirects."""
        rel = urllib.parse.unquote(url_path).lstrip('/')
        base = os.path.join(ROOT, 'docs', 'mockups')
        full = os.path.normpath(os.path.join(ROOT, rel))
        if not (full == base or full.startswith(base + os.sep)):
            return ('miss', None)                       # chặn ../ thoát khỏi thư mục
        if os.path.isdir(full):
            for name in ('index.html', 'index.htm'):
                cand = os.path.join(full, name)
                if os.path.isfile(cand):
                    return ('file', cand, rel.rstrip('/') + '/' + name)
            return ('miss', None)
        if os.path.isfile(full):
            return ('file', full, rel)
        if os.path.isfile(full + '.html'):
            return ('file', full + '.html', rel + '.html')
        return ('miss', None)

    def route(self, url_path, query):
        """Chạy đúng trình tự của Cloudflare Pages: _redirects → xử lý HTML → tệp thật.

        Quan trọng: đích của luật 200 cũng bị xử lý HTML như một yêu cầu mới
        (Pages làm vậy thật, nên mới sinh ra vòng lặp). Mình đếm số lần nhảy và
        bắt vòng lặp ngay trong server — thay vì để trình duyệt treo như bản thật.
        """
        if url_path.startswith(self.MOCKUP_PREFIX):
            return self.serve_mockup(url_path)
        seen = []
        pending = None      # bước 308 "bỏ đuôi .html" mà Pages sẽ gửi cho trình duyệt
        p = url_path
        for _ in range(12):
            if p in seen:
                return ('loop', seen + [p])
            seen.append(p)
            dst, status = self.rewrite(p)

            if dst:
                d = urllib.parse.urlsplit(dst)
                # So sánh ĐƯỜNG DẪN thôi: luật không kèm query thì query của người
                # đọc vẫn được giữ nguyên (?ch=3 vẫn phải vào tới trang truyện).
                same = (d.path == p and (not d.query or d.query == query))
                if status == '200' and not same:
                    # Pages coi đích 200 là bước "đổi địa chỉ rồi đi tiếp". Đích nằm
                    # DƯỚI tiền tố của luật (vd `/the-loai/* → /the-loai/x`) thì lần
                    # sau lại khớp đúng luật đó ⇒ vô hạn ⇒ 500 trên trang thật.
                    src = self.rule_src_for(p)
                    if src and '*' in src:
                        head = src.partition('*')[0]
                        if head and d.path.startswith(head):
                            return ('loop', seen + [d.path])
                if status == '200':                       # proxy: viết lại rồi đi tiếp
                    # Luật TỰ TRỎ VỀ CHÍNH NÓ (mỗi bộ truyện đều có luật
                    # `/truyen/<slug>/ → /truyen/<slug>/ 200`) không phải vòng lặp:
                    # Pages coi như không viết lại gì rồi phục vụ tệp thật —
                    # trước đây server trả 508 nên mọi trang truyện đều không mở được.
                    if not same:
                        query = d.query or query
                        p = d.path
                        continue
                elif status in ('301', '302', '303', '307', '308'):
                    loc = dst if d.query or not query else dst + '?' + query
                    return ('redirect', int(status), loc)
            clean = self.html_clean(p)                    # Pages tự bỏ .html / dấu / thừa
            if clean and clean != p:
                if pending is None:
                    pending = ('redirect', 308, clean + (('?' + query) if query else ''))
                p = clean                                 # đi tiếp để xem có quay lại không
                continue
            full, rel = self.find_file(p)
            if full:
                return pending or ('file', full, rel)
            return pending or ('miss', None)
        return ('loop', seen)

    def send_loop(self, chain):
        """Vòng lặp redirect: trả 508 kèm đường đi để biết sửa chỗ nào."""
        body = ('<h1>508 · Vòng lặp chuyển hướng trong _redirects</h1>'
                '<p>Đường đi: <code>' + ' → '.join(chain) + ' → …</code></p>'
                '<p>Đích của luật 200 KHÔNG ĐƯỢC là tệp <code>.html</code>: Cloudflare Pages '
                'tự bỏ đuôi <code>.html</code> (308) nên sẽ quay lại đúng luật vừa khớp.</p>'
                '<p>Ví dụ sai: <code>/truyen/*  /truyen.html  200</code><br>'
                'Viết đúng: <code>/truyen/*  /truyen  200</code></p>').encode('utf-8')
        self.send_response(508)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(body)

    def send_file(self, full, rel, head_only=False, extra_headers=None):
        try:
            with open(full, 'rb') as f:
                body = f.read()
        except OSError:
            self.send_error(404, 'Not Found')
            return
        ext = os.path.splitext(full)[1].lower()
        ctype = MIME.get(ext, 'application/octet-stream')
        if ext == '.html':
            # Mockup trong docs/ giữ nguyên bản gốc: không nhãn “xem thử trên máy”,
            # không script tự tải lại — mockup là bản để duyệt, phải sạch.
            if not rel.startswith('docs/mockups/'):
                body = self.inject(body)
            body = body.replace(b'__DEV_LIVE__', b'')
        # Nén như Pages thật: máy chủ này KHÔNG nén thì cz.css 193 kB đi nguyên
        # trên mạng còn Pages chỉ gửi ~33 kB — đo Lighthouse ở đây sẽ ra điểm
        # hiệu năng thấp giả tạo (FCP 2,9 s) mà không nói gì về bản thật.
        enc = None
        if (ext in GZIP_EXT and len(body) > 1024
                and 'gzip' in (self.headers.get('Accept-Encoding') or '')):
            body = gzip.compress(body, 6)
            enc = 'gzip'
        self.send_response(200)
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(len(body)))
        if enc:
            self.send_header('Content-Encoding', enc)
            self.send_header('Vary', 'Accept-Encoding')
        self.send_header('Cache-Control', 'no-store')      # luôn thấy bản mới khi F5
        for k, v in (extra_headers or {}).items():
            self.send_header(k, v)
        self.end_headers()
        if not head_only:
            self.wfile.write(body)

    #: tệp quyết định “bản đang chạy” — đổi một cái là trang tự tải lại
    BUILD_FILES = ('index.html', 'cz.css', 'cz-reader.css', 'cz-hero.js',
                   'cz-home.js', 'cz-app.js', 'sw.js')

    def build_stamp(self):
        """Dấu vân tay của bản đang phục vụ (mtime + kích thước các tệp chính)."""
        parts = []
        for name in self.BUILD_FILES:
            try:
                st = os.stat(os.path.join(ROOT, name))
                parts.append('%s:%d:%d' % (name, int(st.st_mtime), st.st_size))
            except OSError:
                parts.append(name + ':0:0')
        return hashlib.md5('|'.join(parts).encode()).hexdigest()[:8]

    def inject(self, body):
        """Bơm cấu hình chạy-thử vào HTML."""
        try:
            html = body.decode('utf-8')
        except UnicodeDecodeError:
            return body
        api = self.api if self.api is not None else ''
        cfg = json.dumps(api)
        # Bản xem thử KHÔNG được phục vụ bởi Service Worker đã cài từ lần trước:
        # SW giữ HTML/CSS/JS cũ trong kho riêng nên F5 vẫn ra bản cũ (“không khác
        # gì”). Đoạn script dưới gỡ đăng ký + xoá kho một lần rồi tự tải lại, và
        # hỏi /__czbuild mỗi 1,2 s để tự tải lại khi có bản mới.
        stamp = self.build_stamp()
        # Ghi chú (Python, không lọt vào JS):
        # · Chặn ĐĂNG KÝ service worker ngay từ đầu — cz-app.js đăng ký SW sau
        #   khi trang tải xong; không chặn thì vừa gỡ đã cài lại, bản cũ quay về.
        # · Gỡ đăng ký cũ + xoá kho cache một lần rồi tự tải lại (cờ sessionStorage
        #   để không lặp vô hạn).
        # · Hỏi /__czbuild mỗi 1,2 s: sửa tệp là trang tự tải lại bản mới.
        patch = (
            '<script>/* ssochuz dev server */'
            'window.CZ_API=%s;window.CZ_DEV=true;window.__CZB=%s;'
            'try{if(navigator.serviceWorker){'
            'navigator.serviceWorker.register=function(){'
            'return Promise.resolve({waiting:null,installing:null,'
            'addEventListener:function(){}})}}}catch(e){}'
            'if(navigator.serviceWorker&&navigator.serviceWorker.getRegistrations){'
            'navigator.serviceWorker.getRegistrations().then(function(rs){'
            'if(!rs.length)return;'
            'rs.forEach(function(r){try{r.unregister()}catch(e){}});'
            'var done=function(){if(!sessionStorage.getItem("czdev-fresh")){'
            'sessionStorage.setItem("czdev-fresh","1");location.reload()}};'
            'if(window.caches&&caches.keys){caches.keys().then(function(ks){'
            'Promise.all(ks.map(function(k){return caches.delete(k)}))'
            '}).then(done,done)}else done()'
            '});}'
            'window.__czPoll=function(){fetch("/__czbuild",{cache:"no-store"})'
            '.then(function(r){return r.text()}).then(function(v){'
            'if(v!==window.__CZB){location.reload()}else{setTimeout(window.__czPoll,1200)}})'
            '.catch(function(){setTimeout(window.__czPoll,3000)})};'
            'setTimeout(window.__czPoll,1200);</script>' % (cfg, json.dumps(stamp)))
        # thẻ cz-config.js trong bản build LUÔN có ?v=... nên so khớp chính xác
        # chuỗi không có query là trượt ⇒ script cấu hình (và cả script tự tải
        # lại của dev server) biến mất êm. Dùng regex nuốt luôn phần ?v=.
        html, hit = re.subn(r'<script src="/cz-config\.js[^"]*"></script>',
                            lambda m: patch, html, count=1)
        if not hit:
            html = html.replace('</head>', patch + '</head>', 1)
        # hiện nhãn nhỏ cho biết đang chạy bản xem thử
        html = html.replace('</body>',
                            '<div style="position:fixed;left:10px;bottom:10px;z-index:99;'
                            'font:11px/1.4 system-ui;padding:5px 9px;border-radius:99px;'
                            'background:rgba(20,16,24,.82);color:#ffb3c7;border:1px solid rgba(255,255,255,.14)">'
                            'xem thử trên máy · dữ liệu %s · bản %s</div></body>'
                            % ('Worker (KV)' if api else 'tĩnh /data', stamp))
        return html.encode('utf-8')

    # ---------- HTTP ----------
    def do_GET(self):
        self.serve(False)

    def do_HEAD(self):
        self.serve(True)

    def send_build_stamp(self, head_only=False):
        body = self.build_stamp().encode('utf-8')
        self.send_response(200)
        self.send_header('Content-Type', 'text/plain; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        if not head_only:
            self.wfile.write(body)

    def serve(self, head_only):
        split = urllib.parse.urlsplit(self.path)
        if split.path == '/__czbuild':
            return self.send_build_stamp(head_only)
        res = self.route(split.path, split.query)
        kind = res[0]
        if kind == 'file':
            return self.send_file(res[1], res[2], head_only)
        if kind == 'redirect':
            self.send_response(res[1])
            self.send_header('Location', res[2])
            self.send_header('Content-Length', '0')
            self.end_headers()
            return
        if kind == 'loop':
            return self.send_loop(res[1])
        self.send_error(404, 'Not Found')


def main():
    make_output_safe()
    ap = argparse.ArgumentParser(description='ssochuz · xem thử trên máy (giống Cloudflare Pages)')
    ap.add_argument('--port', type=int, default=8080)
    ap.add_argument('--host', default='127.0.0.1',
                    help='mặc định chỉ nghe trên máy này; đặt 0.0.0.0 nếu cần xem thử từ máy khác trong mạng LAN')
    ap.add_argument('--api', nargs='?', const='__CFG__', default=None,
                    help="dùng Worker thật để lấy dữ liệu KV (mặc định: tắt, dùng /data)")
    ap.add_argument('--quiet', action='store_true')
    args = ap.parse_args()

    api = None
    if args.api == '__CFG__':
        try:
            txt = open(os.path.join(ROOT, 'cz-config.js'), encoding='utf-8').read()
            m = re.search(r"CZ_API\s*=\s*'([^']*)'", txt)
            api = (m.group(1) if m else '').strip()
            if api and not api.startswith('http'):
                api = 'https://' + api
        except OSError:
            api = ''
        print('· Đọc Worker từ cz-config.js:', api or '(trống → dùng /data)')
    elif args.api:
        api = args.api
    else:
        api = ''

    Handler.rules = load_redirects()
    Handler.api = api
    Handler.quiet = args.quiet
    srv = ThreadingHTTPServer((args.host, args.port), Handler)
    print('ssochuz · xem thử trên máy — http://localhost:%d' % args.port)
    print('  · thư mục gốc:', ROOT)
    print('  · nguồn dữ liệu:', 'Worker KV ' + api if api else 'file tĩnh /data')
    print('  · viết lại đường dẫn:', ', '.join('%s → %s %s' % r for r in Handler.rules) or '(không có)')
    for w in audit_redirects(Handler.rules):
        print('  ⚠ _redirects SAI:', w)
    if not audit_redirects(Handler.rules):
        print('  · _redirects: không có luật nào dễ thành vòng lặp ✓')
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print('\n· dừng')


if __name__ == '__main__':
    main()
