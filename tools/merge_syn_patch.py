# -*- coding: utf-8 -*-
"""merge_syn_patch.py — Vá đúng 22 `syn`/`synFull` bị cắt lên Cloudflare KV live.

Mục đích
--------
`data/patch-syn-fe22-2026-12-31.json` chứa đầy đủ văn án của 22 bộ bị cắt
giữa chừng (cộng `love-in-the-fast-lane`). Script này hợp nhất patch đó vào
registry LIVE trên KV — chỉ đụng đúng 2 trường của đúng 22 slug, mọi thứ khác
giữ nguyên byte-for-byte (về cấu trúc).

An toàn
-------
- Mặc định là DRY-RUN: chỉ đọc + in diff, KHÔNG ghi gì.
- `--apply` mới ghi: (1) backup bản live ra file trước khi PUT; (2) PUT 1 lần
  duy nhất (nguyên tử); (3) GET lại và verify patch đã áp đúng + mọi trường
  ngoài 22 bộ không đổi.
- KHÔNG bao giờ log ADMIN_KEY. Key đọc từ --key hoặc biến môi trường ADMIN_KEY.
- KHÔNG push cả data/registry.json lên KV: live KV (rev 2026-12-30 16:52) MỚI
  HƠN bản backup repo (rev 2026-12-29 18:08). Script chỉ merge 22 bộ.

Cách dùng
---------
  # 1) Xem diff trước (an toàn, chỉ GET):
  ADMIN_KEY=không-cần python3 tools/merge_syn_patch.py --dry-run   # mặc định
  python3 tools/merge_syn_patch.py

  # 2) Thử trên file local (không đụng mạng, không cần key):
  git show e5258d23:data/registry.json > /tmp/fake-live.json
  python3 tools/merge_syn_patch.py --from-file /tmp/fake-live.json
  python3 tools/merge_syn_patch.py --from-file /tmp/fake-live.json --apply

  # 3) Apply thật lên KV live (cần ADMIN_KEY, chạy bởi chủ):
  ADMIN_KEY=... python3 tools/merge_syn_patch.py --apply
"""
import argparse, json, re, sys, os, time, urllib.request, urllib.error

DEFAULT_API = 'https://chuseoz-cms.kimtong1906.workers.dev'
DEFAULT_PATCH = 'data/patch-syn-fe22-2026-12-31.json'
SLUG_RE = re.compile(r'^[a-z0-9][a-z0-9._-]{0,79}$')
SYNCED_FIELDS = ('syn', 'synFull')


def http(method, api, path, key=None, payload=None, timeout=60):
    url = api.rstrip('/') + path
    data = json.dumps(payload, ensure_ascii=False).encode('utf-8') if payload is not None else None
    req = urllib.request.Request(url, data=data, method=method)
    req.add_header('User-Agent', 'Mozilla/5.0 (compatible; ssochuz-syn-merge/1.0)')
    req.add_header('content-type', 'application/json; charset=utf-8')
    if key:
        req.add_header('X-Admin-Key', key)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            body = r.read().decode('utf-8', errors='replace')
            try:
                return r.status, json.loads(body), body
            except json.JSONDecodeError:
                return r.status, {'raw': body[:400]}, body
    except urllib.error.HTTPError as e:
        body = e.read().decode('utf-8', errors='replace')
        try:
            return e.code, json.loads(body), body
        except json.JSONDecodeError:
            return e.code, {'raw': body[:400]}, body
    except Exception as e:
        return None, {'error': '%s: %s' % (type(e).__name__, e)}, ''


def load_patch(path):
    with open(path, encoding='utf-8') as f:
        patch = json.load(f)
    updates = patch.get('updates')
    if not isinstance(updates, list) or not updates:
        sys.exit('PATCH không hợp lệ: thiếu mảng "updates" trong %s' % path)
    seen, entries = set(), []
    for i, u in enumerate(updates):
        slug = u.get('slug')
        if not isinstance(slug, str) or not SLUG_RE.match(slug):
            sys.exit('PATCH: slug #%d không hợp lệ: %r' % (i, slug))
        if slug in seen:
            sys.exit('PATCH: slug trùng: %s' % slug)
        seen.add(slug)
        for k in ('syn', 'synFull'):
            if not isinstance(u.get(k), str) or not u[k].strip():
                sys.exit('PATCH: %s thiếu/không phải chuỗi ở trường %r' % (slug, k))
        entries.append({'slug': slug, 'syn': u['syn'], 'synFull': u['synFull']})
    return entries


def merge(live, entries):
    """Trả về (merged, diffs, errors). merged là bản sao cấu trúc của live."""
    merged = json.loads(json.dumps(live, ensure_ascii=False))
    lib = merged.get('lib')
    if not isinstance(lib, list):
        return None, [], ['registry live không có mảng "lib"']
    index = {m.get('slug'): m for m in lib if isinstance(m, dict)}
    errors, diffs = [], []
    for e in entries:
        m = index.get(e['slug'])
        if m is None:
            errors.append('slug không có trong registry live: %s' % e['slug'])
            continue
        for field in SYNCED_FIELDS:
            before = m.get(field)
            after = e[field]
            if before == after:
                continue
            diffs.append({'slug': e['slug'], 'field': field,
                          'before': before, 'after': after})
            m[field] = after
    return merged, diffs, errors


def untouched_check(live, merged, allow_root=()):
    """Mọi trường ngoài syn/synFull của 22 slug phải giữ nguyên (so cấu trúc).
    allow_root: các khoá gốc được phép khác (vd 'rev'/'updated' do Worker tự bump)."""
    if set(live.keys()) != set(merged.keys()):
        return 'tập khoá gốc registry khác nhau'
    for k, v in live.items():
        if k == 'lib' or k in allow_root:
            continue
        if v != merged[k]:
            return 'trường gốc %r bị thay đổi ngoài ý muốn' % k
    lv, mv = live['lib'], merged['lib']
    if len(lv) != len(mv):
        return 'số bộ trong thư viện khác nhau (%d vs %d)' % (len(lv), len(mv))
    for a, b in zip(lv, mv):
        if a.get('slug') != b.get('slug'):
            return 'thứ tự/slug thư viện khác nhau tại %s' % a.get('slug')
        for key in set(a.keys()) | set(b.keys()):
            if key in SYNCED_FIELDS:
                continue
            if a.get(key) != b.get(key):
                return 'bộ %s: trường %r bị thay đổi ngoài ý muốn' % (a.get('slug'), key)
    return None


def print_diff(diffs):
    syn_diffs = [d for d in diffs if d['field'] == 'syn']
    full_diffs = [d for d in diffs if d['field'] == 'synFull']
    print('== Diff: %d trường syn, %d trường synFull ==' % (len(syn_diffs), len(full_diffs)))
    for d in diffs:
        b, a = d['before'] or '', d['after'] or ''
        print('- %s [%s]: %d -> %d ký tự' % (d['slug'], d['field'], len(b), len(a)))
        print('    trước: %r' % (b[:70] + ('…' if len(b) > 70 else '')))
        print('    sau   : %r' % (a[:70] + ('…' if len(a) > 70 else '')))


def verify_patched(obj, entries):
    lib = obj.get('lib') if isinstance(obj, dict) else None
    index = {m.get('slug'): m for m in (lib or []) if isinstance(m, dict)}
    bad = []
    for e in entries:
        m = index.get(e['slug'])
        if m is None:
            bad.append('%s: biến mất khỏi registry sau apply?!' % e['slug'])
            continue
        for field in SYNCED_FIELDS:
            if m.get(field) != e[field]:
                bad.append('%s.%s không khớp patch sau apply' % (e['slug'], field))
    return bad


def main():
    ap = argparse.ArgumentParser(description='Vá 22 syn/synFull lên KV live (mặc định dry-run).')
    ap.add_argument('--api', default=DEFAULT_API)
    ap.add_argument('--patch', default=DEFAULT_PATCH)
    ap.add_argument('--from-file', help='đọc registry từ file local thay vì GET /api/registry (dùng để thử)')
    ap.add_argument('--apply', action='store_true', help='ghi thật (PUT). Không có cờ này = dry-run.')
    ap.add_argument('--key', default=os.environ.get('ADMIN_KEY', ''), help='ADMIN_KEY (hoặc biến môi trường ADMIN_KEY)')
    ap.add_argument('--backup', help='đường dẫn file backup bản live (mặc định /tmp/registry-live-backup-<ts>.json)')
    a = ap.parse_args()

    entries = load_patch(a.patch)
    print('patch: %d bộ (%s)' % (len(entries), a.patch))

    # 1) Lấy live registry (đọc)
    if a.from_file:
        with open(a.from_file, encoding='utf-8') as f:
            live = json.load(f)
        live_raw = json.dumps(live, ensure_ascii=False, indent=2)
        print('live: đọc từ file %s' % a.from_file)
    else:
        st, live, live_raw = http('GET', a.api, '/api/registry')
        if st != 200 or not isinstance(live, dict):
            sys.exit('GET /api/registry thất bại (HTTP %s): %s' % (st, json.dumps(live, ensure_ascii=False)[:300]))
        print('live: rev=%s, %d bộ' % (live.get('rev'), len(live.get('lib') or [])))

    # 2) Merge trong bộ nhớ
    merged, diffs, errors = merge(live, entries)
    if errors:
        print('LỖI — không áp dụng gì:', file=sys.stderr)
        for e in errors:
            print('  - %s' % e, file=sys.stderr)
        sys.exit(2)
    extra = untouched_check(live, merged)
    if extra:
        sys.exit('AN TOÀN DỪNG: %s' % extra)
    print_diff(diffs)
    if not diffs:
        print('Không có gì để đổi — KV live đã khớp patch.')
        return

    # 3) Dry-run dừng ở đây
    if not a.apply:
        print('\nDRY-RUN: không ghi gì. Thêm --apply để PUT lên KV live (cần ADMIN_KEY).')
        return

    # 4) Apply
    backup = a.backup or '/tmp/registry-live-backup-%s.json' % time.strftime('%Y%m%d-%H%M%S')
    with open(backup, 'w', encoding='utf-8') as f:
        f.write(live_raw)
    print('backup bản live -> %s' % backup)

    if a.from_file:
        # Ghi đè file local (chỉ để thử, không đụng mạng)
        with open(a.from_file, 'w', encoding='utf-8') as f:
            f.write(json.dumps(merged, ensure_ascii=False, indent=2))
        bad = verify_patched(merged, entries)
        if bad:
            print('\nVERIFY SAU APPLY THẤT BẠI:', file=sys.stderr)
            for b in bad:
                print('  - %s' % b, file=sys.stderr)
            print('Khôi phục bằng: cp %s %s' % (backup, a.from_file), file=sys.stderr)
            sys.exit(4)
        print('from-file apply: đã ghi %s và verify khớp patch (%d bộ).' % (a.from_file, len(entries)))
        return

    key = re.sub(r'[\u200B-\u200D\uFEFF]', '', (a.key or '')).strip().strip('\'"')
    if not key:
        sys.exit('Thiếu ADMIN_KEY (truyền --key hoặc đặt biến môi trường ADMIN_KEY). Backup đã lưu ở %s' % backup)
    st, resp, _ = http('PUT', a.api, '/api/registry', key=key, payload=merged)
    if st not in (200, 201) or (isinstance(resp, dict) and resp.get('ok') is False):
        sys.exit('PUT /api/registry thất bại (HTTP %s): %s\nBackup bản live ở %s' % (st, json.dumps(resp, ensure_ascii=False)[:300], backup))
    print('PUT /api/registry: HTTP %s %s' % (st, json.dumps(resp, ensure_ascii=False)[:200]))

    # 5) Verify sau apply
    st, live2, _ = http('GET', a.api, '/api/registry')
    if st != 200 or not isinstance(live2, dict):
        sys.exit('PUT xong nhưng GET lại thất bại (HTTP %s) — kiểm tra thủ công; backup ở %s' % (st, backup))
    bad = verify_patched(live2, entries)
    leftover = untouched_check(live, live2, allow_root=('rev', 'updated', 'updatedAt'))
    if bad or leftover:
        sys.exit('VERIFY SAU APPLY CÓ VẤN ĐỀ: %s (backup bản live trước khi PUT: %s)' % (bad + ([leftover] if leftover else []), backup))
    print('VERIFY OK: 22 bộ đã khớp patch trên KV live (rev=%s).' % live2.get('rev'))


if __name__ == '__main__':
    main()
