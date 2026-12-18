# Temporary: checks the PDFs made on this runner. Prints pages per PDF and any
# CV value missing from the extracted text. Fails only on a non-A4 page.
import json, os, re, sys, glob
from pypdf import PdfReader

root = sys.argv[1]
bad = 0
for pdf in sorted(glob.glob(os.path.join(root, 'out', '*.pdf'))):
    name = os.path.basename(pdf)[:-4]
    fixture = name.rsplit('-', 1)[0]
    cv = json.load(open(os.path.join(root, 'fixtures', fixture + '.json'), encoding='utf-8'))['data']
    reader = PdfReader(pdf)
    sizes = {(round(float(p.mediabox.width)), round(float(p.mediabox.height))) for p in reader.pages}
    if sizes != {(595, 842)}:
        bad += 1
        print(f'NOT-A4 {name} {sizes}')
    text = re.sub(r'\s+', '', ''.join(p.extract_text() or '' for p in reader.pages)).lower()
    p = cv.get('personal', {})
    want = [p.get('fullName'), p.get('jobTitle'), p.get('email'), p.get('city')]
    for e in cv.get('experience', []): want += [e['role'], e['company']]
    for e in cv.get('education', []): want += [e['degree'], e['university']]
    for key, field in (('skills', 'name'), ('languages', 'name'), ('certificates', 'name'), ('projects', 'title')):
        want += [e[field] for e in cv.get(key, [])]
    want = [w for w in want if w]
    missing = [w for w in want if re.sub(r'\s+', '', w).lower() not in text]
    links = sum(len(pg.get('/Annots') or []) for pg in reader.pages)
    print(f'RESULT {name} pages={len(reader.pages)} values={len(want)} missing={len(missing)} links={links} {missing[:3] if missing else ""}')
sys.exit(1 if bad else 0)
