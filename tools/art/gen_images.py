#!/usr/bin/env python3
"""Generate pictures with Codex's built-in image_gen, one `codex exec` session per picture.

Usage:
  python3 tools/art/gen_images.py --prompts tools/art/concept.json --out art-src/concept [--only name ...] [--parallel 6]

prompts json: [{"name": "ui_a", "prompt": "...", "refs": ["optional/ref.png"]}, ...]
Output: <out>/<name>.png (copied byte-for-byte from ~/.codex/generated_images/<session>/)
        <out>/gen_log.json (prompt, session id, source path, sha256) - proof the art is AI generated, not copied.
"""
import argparse
import concurrent.futures as cf
import datetime
import hashlib
import json
import pathlib
import re
import shutil
import subprocess
import time

GEN_ROOT = pathlib.Path.home() / '.codex' / 'generated_images'
SID = re.compile(r'session id:\s*([0-9a-f-]{20,})')
PREFIX = ('Call built-in image_gen ONCE immediately with the exact prompt below; do NOT run shell commands, '
          'do NOT call view_image afterwards, and reply DONE in one word.\n\n')


def mcp_off_flags():
    cfg = pathlib.Path.home() / '.codex' / 'config.toml'
    names = set()
    if cfg.is_file():
        for ln in cfg.read_text(encoding='utf-8', errors='replace').splitlines():
            m = re.match(r'^\s*\[mcp_servers\.([A-Za-z0-9_-]+)\]\s*$', ln)
            if m:
                names.add(m.group(1))
    out = []
    for n in sorted(names):
        out += ['-c', 'mcp_servers.%s.enabled=false' % n]
    return out


def run_one(item, out, timeout):
    name = item['name']
    run_dir = out / '_runs' / name
    run_dir.mkdir(parents=True, exist_ok=True)
    start = time.time() - 2
    cmd = ['codex', 'exec', '--skip-git-repo-check', '-s', 'read-only', *mcp_off_flags(),
           '--disable', 'plugins', '--disable', 'hooks', '--enable', 'image_generation',
           '-c', 'model_reasoning_effort="low"', '-C', str(run_dir), '-o', str(run_dir / 'last.txt')]
    for r in item.get('refs', []):
        cmd += ['-i', r]
    cmd += ['--', PREFIX + item['prompt']]
    with open(run_dir / 'run.log', 'w', encoding='utf-8') as log:
        try:
            subprocess.run(cmd, stdin=subprocess.DEVNULL, stdout=log, stderr=subprocess.STDOUT, timeout=timeout)
        except subprocess.TimeoutExpired:
            return name, None, 'timeout'
    text = (run_dir / 'run.log').read_text(errors='ignore')
    m = SID.search(text)
    if not m:
        return name, None, 'no session id'
    sid = m.group(1)
    found = sorted([p for p in (GEN_ROOT / sid).rglob('*.png') if p.stat().st_mtime >= start],
                   key=lambda p: p.stat().st_mtime) if (GEN_ROOT / sid).is_dir() else []
    if not found:
        return name, None, 'no image (see %s)' % (run_dir / 'run.log')
    src = found[-1]
    dst = out / (name + '.png')
    shutil.copyfile(src, dst)
    rec = {'prompt': item['prompt'], 'refs': item.get('refs', []), 'session': sid, 'source': str(src),
           'sha256': hashlib.sha256(dst.read_bytes()).hexdigest(),
           'time': datetime.datetime.now().isoformat(timespec='seconds'), 'tool': 'codex exec image_gen'}
    return name, rec, 'ok'


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--prompts', required=True)
    ap.add_argument('--out', required=True)
    ap.add_argument('--only', nargs='*')
    ap.add_argument('--parallel', type=int, default=8)
    ap.add_argument('--timeout', type=int, default=900)
    a = ap.parse_args()
    items = json.loads(pathlib.Path(a.prompts).read_text(encoding='utf-8'))
    if a.only:
        items = [i for i in items if i['name'] in a.only]
    out = pathlib.Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    log_path = out / 'gen_log.json'
    log = json.loads(log_path.read_text(encoding='utf-8')) if log_path.is_file() else {}
    with cf.ThreadPoolExecutor(max_workers=a.parallel) as ex:
        futs = [ex.submit(run_one, i, out, a.timeout) for i in items]
        for f in cf.as_completed(futs):
            name, rec, status = f.result()
            print('[%s] %s' % (status, name), flush=True)
            if rec:
                log[name] = rec
                log_path.write_text(json.dumps(log, ensure_ascii=False, indent=2), encoding='utf-8')


if __name__ == '__main__':
    main()
