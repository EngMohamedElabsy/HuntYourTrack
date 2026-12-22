import json, urllib.request, urllib.error, sys
TOK = open('/home/sandbox/.vault/github-engmohamedelabsy-a07301/password').read().strip()
OWNER, REPO = 'EngMohamedElabsy', 'HuntYourTrack'; API = 'https://api.github.com'
PROJECT = 'PVT_kwHODv9qYc4BpBJQ'
F = {'status': 'PVTSSF_lAHODv9qYc4BpBJQzhnemus', 'priority': 'PVTSSF_lAHODv9qYc4BpBJQzhthMlY',
     'deadline': 'PVTF_lAHODv9qYc4BpBJQzhnn55M', 'sprint': 'PVTIF_lAHODv9qYc4BpBJQzhtGvOE'}
PRIORITY = {'P0': 'fc024b81', 'P1': '6b400770', 'P2': '5b13b909'}
def call(m, p, b=None):
    d = json.dumps(b).encode() if b is not None else None
    r = urllib.request.Request(API + p, data=d, method=m)
    r.add_header('Authorization', 'Bearer ' + TOK); r.add_header('Accept', 'application/vnd.github+json')
    if d: r.add_header('Content-Type', 'application/json')
    try:
        with urllib.request.urlopen(r) as resp:
            raw = resp.read().decode(); return json.loads(raw) if raw.strip() else {}
    except urllib.error.HTTPError as e:
        sys.stderr.write('HTTP %s %s -> %s\n%s\n' % (e.code, m, p, e.read().decode()[:500])); raise
def gql(q, v): return call('POST', '/graphql', {'query': q, 'variables': v})
for j in json.load(open(sys.argv[1])):
    pr = call('POST', '/repos/%s/%s/pulls' % (OWNER, REPO), {'title': j['title'], 'head': j['head'], 'base': 'main', 'body': open(j['body']).read()})
    n = pr['number']; print('PR #%d %s' % (n, pr['html_url']))
    call('PATCH', '/repos/%s/%s/issues/%d' % (OWNER, REPO, n), {'assignees': [OWNER]})
    call('PATCH', '/repos/%s/%s/issues/%d' % (OWNER, REPO, j['issue']), {'assignees': [OWNER]})
    item = gql('mutation($p:ID!,$c:ID!){addProjectV2ItemById(input:{projectId:$p,contentId:$c}){item{id}}}', {'p': PROJECT, 'c': pr['node_id']})['data']['addProjectV2ItemById']['item']['id']
    for k, v in (('status', {'singleSelectOptionId': '47fc9ee4'}), ('priority', {'singleSelectOptionId': PRIORITY[j['priority']]}),
                 ('deadline', {'date': '2026-12-21'}), ('sprint', {'iterationId': '7b5d38fc'})):
        gql('mutation($p:ID!,$i:ID!,$f:ID!,$v:ProjectV2FieldValue!){updateProjectV2ItemFieldValue(input:{projectId:$p,itemId:$i,fieldId:$f,value:$v}){projectV2Item{id}}}', {'p': PROJECT, 'i': item, 'f': F[k], 'v': v})
    print('  board item %s set' % item)
