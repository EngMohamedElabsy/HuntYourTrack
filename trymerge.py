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
        return {'_error': e.code, '_body': e.read().decode()[:300]}
for n in [int(x) for x in sys.argv[1:]]:
    res = call('PUT', '/repos/%s/%s/pulls/%d/merge' % (OWNER, REPO, n), {'merge_method': 'squash'})
    print('#%d %s' % (n, json.dumps(res)[:300]))
    if res.get('merged'):
        pr = call('GET', '/repos/%s/%s/pulls/%d' % (OWNER, REPO, n))
        head = pr['head']['ref']
        print('   deleted %s: %s' % (head, json.dumps(call('DELETE', '/repos/%s/%s/git/refs/heads/%s' % (OWNER, REPO, head)))[:120]))
