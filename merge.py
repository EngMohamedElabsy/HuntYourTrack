import json, urllib.request, urllib.error, sys
TOK = open('/home/sandbox/.vault/github-engmohamedelabsy-a07301/password').read().strip()
OWNER, REPO = 'EngMohamedElabsy', 'HuntYourTrack'; API = 'https://api.github.com'
def call(m, p, b=None):
    d = json.dumps(b).encode() if b is not None else None
    r = urllib.request.Request(API + p, data=d, method=m)
    r.add_header('Authorization', 'Bearer ' + TOK); r.add_header('Accept', 'application/vnd.github+json')
    if d: r.add_header('Content-Type', 'application/json')
    try:
        with urllib.request.urlopen(r) as resp:
            raw = resp.read().decode(); return json.loads(raw) if raw.strip() else {}
    except urllib.error.HTTPError as e:
        return {'_error': e.code, '_body': e.read().decode()[:400]}
for n in [int(x) for x in sys.argv[1:]]:
    pr = call('GET', '/repos/%s/%s/pulls/%d' % (OWNER, REPO, n))
    sha = pr['head']['sha']
    runs = call('GET', '/repos/%s/%s/commits/%s/check-runs' % (OWNER, REPO, sha)).get('check_runs', [])
    state = {r['name']: (r['status'], r['conclusion']) for r in runs}
    bad = [k for k, v in state.items() if v[1] not in (None, 'success', 'skipped', 'neutral')]
    pend = [k for k, v in state.items() if v[0] != 'completed']
    print('PR #%d %s' % (n, pr['title'][:60]))
    print('   checks: %d, pending: %s, not-success: %s' % (len(runs), pend or 'none', bad or 'none'))
    if pend or bad or not runs:
        print('   -> not merged')
        continue
    res = call('PUT', '/repos/%s/%s/pulls/%d/merge' % (OWNER, REPO, n), {'merge_method': 'squash'})
    print('   -> merge: %s' % (res.get('merged') and res.get('sha') or res))
    if res.get('merged'):
        head = pr['head']['ref']
        dele = call('DELETE', '/repos/%s/%s/git/refs/heads/%s' % (OWNER, REPO, head))
        print('   -> head branch %s deleted: %s' % (head, 'ok' if not dele or '_error' not in dele else dele))
