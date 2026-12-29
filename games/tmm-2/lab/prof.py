import json,glob,collections
p=json.load(open(glob.glob('/tmp/prof/*')[0]))
n={x['id']:x for x in p['nodes']}
c=collections.Counter(p['samples'])
s=collections.Counter()
for i,k in c.items():
    f=n[i]['callFrame'];s[f['functionName']+' '+f['url'].split('/')[-1]+':'+str(f['lineNumber'])]+=k
t=sum(s.values())
for a,b in s.most_common(22):print(round(100*b/t,1),a)
