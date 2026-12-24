"""Run python scripts/import_math_pdf.py PDF_PATH (PyMuPDF, Pillow, numpy).
The original Arabic font has an incorrect Unicode map. Use embedded Lotus
glyph indices for digits and preserve expressions as isolated page fragments.
"""
import hashlib,sys
from PIL import Image
import numpy as np
import pymupdf as fitz,pathlib,json,re,sys
from pathlib import Path
root=Path('.local/math-review')
root.mkdir(parents=True,exist_ok=True)
d=fitz.open(sys.argv[1])
fingerprint=hashlib.sha256(Path(sys.argv[1]).read_bytes()).hexdigest()
if fingerprint!="886c968e10f77be2b14040b4d9be80071e0c396c99cbdc2fabcd3f96cd31dd6c":
 raise ValueError("Unreviewed edition")
(root/'source').write_text(fingerprint)
for i in [*range(207,239),*range(8,207)]:
 p=d[i-1]
 out=root/f'{i}.json'
 if out.exists() and (root/'source').exists() and (root/'source').read_text()==fingerprint:continue
 chars={}
 for s in p.get_texttrace():
  for c,g,pt,box in s['chars']:
   x,y=map(round,pt)
   t=str(g-187) if 'Lotus' in s['font'] and 187<=g<=196 else chr(c)
   if t.strip():chars[x,y]=[t,s['color'][0]>.65 and s['color'][1]<.2]
 lines={}
 for (x,y),(t,red) in sorted(chars.items(),key=lambda item:item[0][1]):
  yy=next((n for n in lines if abs(n-y)<4),y)
  lines.setdefault(yy,[]).append((x,t,red))
 rows=[]
 for y,l in lines.items():
  l.sort()
  red=''.join(t for x,t,r in l if r and x>340)
  if i<207 and not red:continue
  parts=[]
  for x,t,r in l:
   if not parts or x-last>12:parts.append([x,t])
   else:parts[-1][1]+=t
   last=x
  rows.append([y,red,parts])
 rules=sorted(set(round(a['rect'].y0) for a in p.get_drawings() if a['rect'].width>335 and a['rect'].height<4))
 out.write_text(json.dumps([rows,rules]))

(root/'source').write_text(fingerprint)
starts=[8,14,22,25,31,44,52,59,67,71,78,93,99,101,103,106,112,117,121,125,130,142,149,156,170,183,194]
ids=['math-u%d-l%d'%(u,l) for u,k in enumerate([7,4,5,4,5],1) for l in range(1,k+1)]
ids.insert(7,None)
import re,json
def read(n):return json.load(open(f'.local/math-review/{n}.json'))[0]
def keys(i):
 rows=read(i);out=[]
 for y,_,parts in rows:
  for x,v in parts:
   if not re.fullmatch(r'\)\d+',v):continue
   near=[t.replace('ـ','') for h,_,line in rows if abs(h-y)<=7 for a,t in line if 32<x-a<91 and t.replace('ـ','') in list('أبجد')]
   if len(near)==1:out.append((int(v[1:]),near[0],x,y))
 return out


# Verified page, side, vertical table bounds, last multiple-choice question.
tables=[(207,1,0,850,21),(207,0,0,850,38),(208,1,0,850,14),(208,0,0,850,30),(209,1,0,850,32),(210,0,0,850,32),(211,0,0,850,15),None,(213,0,0,850,11),(214,0,0,850,33),(216,1,0,850,44),None,(220,1,0,300,8),(220,1,300,540,7),(220,1,540,850,6),(220,0,0,850,17),(221,0,0,850,3),(222,1,0,460,17),(222,1,460,850,20),(222,0,0,850,10),(223,0,0,850,21),(229,1,0,850,33),(230,1,0,850,15),(231,1,0,850,57),(233,1,0,850,52),(234,1,0,850,7)]
def answer_map(table):
 if not table:return {}
 i,side,a,b,last=table
 result={n:t for n,t,x,y in keys(i) if (x>300)==side and a<y<b}
 if i==221:result[2]=None # two correct options, no automatic grading
 if i==234:result.update({41:"ج",42:"د"})
 assert set(result)==set(range(1,last+1))|({41,42} if i==234 else set()), (i,result)
 return result
fixes={(27,512):(2013,21),(41,318):(2013,68),(135,526):(2017,41),(158,190):(2019,13)}
def labels(i):
 for y,t,_ in read(i):
  m=re.search(r'(19\d\d|20\d\d)\)+(\d{1,3})$',t)
  if (i,y) in fixes:year,n=fixes[i,y]
  elif m:year,n=map(int,m.groups())
  else:continue
  cycle=next((v for k,v in [('ثلاث','الثالثة'),('ثفاث','الثالثة'),('قكاث','الثانية'),('يناث','الثانية'),('وأ','الأولى'),('واا','الأولى'),('اكإ','إكمال'),('اـإ','إكمال'),('اكا','إكمال'),('تاش','دراسات'),('تاس','دراسات'),('ـص','صناعي')] if k in t),'')
  yield y,n,year,cycle
def render(i):
 p=d[i-1].get_pixmap(matrix=fitz.Matrix(2.5,2.5))
 return Image.frombytes('RGB',(p.width,p.height),p.samples)
assets=Path('public/study/ministerial')
assets.mkdir(parents=True,exist_ok=True)
catalog=[];held=[];seen={};checks=[]
for j,(a,b) in enumerate(zip(starts,starts[1:])):
 lesson=ids[j];table=tables[j];answers=answer_map(table)
 last=0
 for i in range(a,b):
  rows=list(labels(i))
  if not rows:continue
  if j==0:
   old=json.loads(Path('backend/data/rateExam.json').read_text(encoding='utf8'))
   for _,n,year,_ in rows:
    assert old[n-1]['number']==n and old[n-1]['page']+5==i and (n not in answers or old[n-1]['key']==answers[n]),(n,i)
  if not lesson or j==0:
   held.append([i,len(rows),'no matching lesson' if not lesson else 'existing rate bank'])
   continue
  cache=root/f'{i}-review.json'
  if cache.exists():
   entries,notes=json.loads(cache.read_text())
   if entries and all((assets/q['image']).exists() for q in entries):
    assert [q['original'] for q in entries]==[r[1] for r in rows]
    for q,(_,n,year,cycle) in zip(entries,rows):
     q.update(year=year,cycle=cycle,exam=str(year)+' '+cycle)
    catalog.extend(entries);checks.extend(notes);last=entries[-1]['original'];continue
  img=render(i)
  lines=json.loads((root/f'{i}.json').read_text())[1]
  ink=(np.asarray(img.convert('L'))[:,65:-65]<190).sum(axis=1)
  def gap(y):
   # Midpoint of whitespace preceding a heading, using the nearest separator.
   rules=[v for v in lines if y-65<v<y-11]
   if rules:return round((max(rules)+1)*2.5)
   near=round((y-17)*2.5)
   return min(range(near-26,near+12),key=lambda z:ink[z-2:z+3].sum()*100+abs(z-near))
  for k,(y,n,year,cycle) in enumerate(rows):
   assert n==last+1,(i,n,last)
   last=n
   top=gap(y)
   bottom=gap(rows[k+1][0]) if k+1<len(rows) else 1950
   # Never include another section heading in the preceding question.
   rules=[v for v in lines if y+21<v<bottom/2.5-6]
   if rules:bottom=round(min(rules)*2.5)
   tight=np.flatnonzero(ink[top:bottom]>2)
   if not len(tight):raise ValueError((i,n))
   clip=img.crop((63,max(top,top+int(tight[0])-7),img.width-63,min(bottom,top+int(tight[-1])+9)))
   sig=hashlib.sha256(clip.tobytes()).hexdigest()
   if sig in seen:held.append([i,n,'duplicate',seen[sig]]);continue
   seen[sig]=[i,n]
   name=f'{lesson}-{n}.png'
   path=assets/name
   if not path.exists() or hashlib.sha256(Image.open(path).tobytes()).hexdigest()!=sig:clip.save(path,compress_level=2)
   if ink[top:top+2].max()>15 or ink[bottom-2:bottom].max()>15 or clip.height<80:checks.append([i,n,clip.height])
   catalog.append(dict(number=(j+1)*1000+n,original=n,lessonId=lesson,page=i,year=year,cycle=cycle,exam=str(year)+' '+cycle,
     prompt=f'السؤال {n} من صفحة {i}',image=name,options=list('أبجد') if n in answers else [],
     key=answers.get(n),keyPage=(235 if i==189 else table[0]) if n in answers else None))
  cache.write_text(json.dumps([[q for q in catalog if q['page']==i],[x for x in checks if x[0]==i]]))
 print(lesson,last,flush=True)
review={(25,4),(36,33),(50,53),(50,54),(54,24),(83,27),(83,32),(84,33),(89,68),(92,88),(136,47),(136,52),(137,60),(138,75),(138,76),(142,6),(165,59),(177,45),(190,52),(112,2)}
assert len({q['number'] for q in catalog})==len(catalog)
for q in catalog:
 if (q['page'],q['original']) in review:
  held.append([q['page'],q['original'],'multiple answers' if q['page']==112 else 'crop boundary'])
catalog=[q for q in catalog if (q['page'],q['original']) not in review]
Path('backend/data/mathBank.json').write_text(json.dumps(catalog,ensure_ascii=False,indent=1),encoding='utf8')
(root/'checks.json').write_text(json.dumps(checks))
(root/'held.json').write_text(json.dumps(held))


# Audited ranges in the two columns of the answer appendix.
# Only export isolated single-row keys, never grade written work by string.
import base64,io
ranges={
14:"207L39-45 208R46-54",22:"208R15-16",25:"208L31-37 209R38-44",
31:"209L33-54 210R62-78 210L79-85",44:"211R33-51 211L52-63",
52:"212R16-29 212L30-38",67:"214R12-24",71:"215R34-43 215L44-49",
93:"219R1-14 219L15-28",99:"220R9-9",101:"220R8-11",103:"220L7-15",
106:"220L18-20 221R21-36",112:"221L4-17",117:"222R18-19",
121:"222L21-26",125:"222L11-15 223R16-28",
130:"224R22-36 225R37-51 226R52-67 227R68-83 228R84-91",
142:"229L34-41",149:"230R16-22 230L23-43",156:"232R68-80",
170:"233L53-73 234R74-78 234L79-82",183:"234R8-13 234L14-24 235R25-33 235L34-40 235R43-47 235L48-55"}
images={}
published={q['number'] for q in catalog if not q['options']}
for section,groups in ranges.items():
 for group in groups.split():
  i,side,start,end=re.fullmatch(r'(\d+)([LR])(\d+)-(\d+)',group).groups()
  i=int(i);right=side=='R'
  r={}
  for span in d[i-1].get_texttrace():
   for c,g,(x,y),_ in span['chars']:
    if 'Lotus' in span['font'] and (187<=g<=196 or chr(c)==')') and (x>480 if right else 230<x<300):
     r.setdefault(int(y),{})[x]=str(g-187) if 187<=g<=196 else ')'
  markers=[(y,int(m[1])) for y,v in sorted(r.items()) if (m:=re.search(r'\)(\d+)$',''.join(v[x]for x in sorted(v))))]
  im=render(i)
  a,b=(50,548) if 224<=i<=228 else ((302,548) if right else (50,292))
  part=im.crop((int(a*2.5),0,int(b*2.5),im.height))
  ink=np.asarray(part.convert('L'))<175
  # Ignore thin continuous vertical borders only while finding white space.
  ink[:,ink.mean(axis=0)>.4]=False
  rows=ink.any(axis=1)
  for y,n in markers:
   num=(starts.index(section)+1)*1000+n
   if num not in published or not int(start)<=n<=int(end):continue
   if sum(k==n for _,k in markers)!=1:continue
   mid=int((y-5)*2.5)
   def boundary(direction):
    return next((z for t in range(16,80) if not rows[(z:=mid+t*direction)-4:z+4].any()),None)
   lo,hi=boundary(-1),boundary(1)
   if not lo or not hi or any(lo<(v-5)*2.5<hi and v!=y for v,_ in markers):continue
   cols=np.flatnonzero(ink[lo:hi].any(axis=0))
   if not len(cols) or cols[-1]-cols[0]<46:continue
   buf=io.BytesIO()
   part.crop((max(0,int(cols[0])-6),lo,int(cols[-1])+6,hi)).save(buf,format='PNG')
   images[num]=dict(keyPage=i,answerImage=base64.b64encode(buf.getvalue()).decode())
# Exclude "answer yourself", proofs, split rows and ambiguous borders.
excluded={2045,2047,2048,3015,4032,4044,5039,5065,6035,6036,6050,6051,6056,
7017,7018,7019,7021,7023,7026,7027,7028,7029,7033,9014,9016,9018,9019,
9020,9021,9022,9023,10035,10036,10040,10041,10047,10049,14010,15008,
15014,16023,18018,21036,23023,23042,23043,25055,25057,25059,25061,25062,
25066,25067,25072,25073,25079,26049}
images={k:v for k,v in images.items() if k not in excluded and not 24068<=k<=24080
 and not 26008<=k<=26012 and not 17004<=k<=17017}
Path('backend/data/mathAnswers.json').write_text(json.dumps(images))
print('answer crops',len(images))
