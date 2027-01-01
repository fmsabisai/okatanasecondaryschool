"""Makes the pictures of README.md, in .github/readme: the moving banner, the trailer, the cards of the films and booklets, and all QR codes.
Needs the folder with the films (STUDIO), ffmpeg, and Python with Pillow, OpenCV, segno, pypdf.   python docs/readme/make.py [banner|trailer|cards|qr|words]"""
import json, math, os, subprocess, sys; import cv2, numpy as np, segno; from PIL import Image, ImageDraw, ImageFilter, ImageFont; from pypdf import PdfReader
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..')); ST = os.environ.get('STUDIO', '/home/claude/studio'); OUT = f'{ROOT}/.github/readme'; SITE = 'https://okatanasecondaryschool.web.app'; MEDIA = 'https://fmsabisai.github.io/okatanasecondaryschool/media'
FF = '/usr/share/fonts/truetype/google-fonts/ofl/sourcesans3/SourceSans3[wght].ttf'; NAVY, DEEP, BLUE, SKY, GOLD, CREAM = (13, 33, 66), (9, 24, 50), (27, 74, 138), (67, 139, 242), (233, 195, 104), (253, 249, 238)
G = json.load(open(f'{ROOT}/src/data/guide.json')); WHO = dict(everybody='For everybody', teacher='For teachers', parent='For parents', learner='For learners', principal='For the principal', hostel='For the hostel', staff='For all staff')
def font(s, w=600):
    f = ImageFont.truetype(FF, s); f.set_variation_by_axes([w]); return f
def rounded(im, r):
    k = 3; m = Image.new('L', (im.width * k, im.height * k), 0); ImageDraw.Draw(m).rounded_rectangle([0, 0, im.width * k - 1, im.height * k - 1], r * k, fill=255); im = im.convert('RGBA'); im.putalpha(m.resize(im.size, Image.LANCZOS)); return im
def box(size, color, r): return rounded(Image.new('RGBA', size, color + (255,)), r)
def shield(h, color, a=255):
    k = 4; w = h * .84; P = [(0, .12), (.5, 0), (1, .12)] + [(1 - .5 * (1 - math.cos(t * math.pi / 2)) ** 1.25, .55 + .45 * math.sin(t * math.pi / 2)) for t in np.linspace(0, 1, 24)] + [(.5 * (1 - math.cos(t * math.pi / 2)) ** 1.25, .55 + .45 * math.sin(t * math.pi / 2)) for t in np.linspace(1, 0, 24)]
    im = Image.new('RGBA', (int(w * k), int(h * k)), (0, 0, 0, 0)); ImageDraw.Draw(im).polygon([(x * (w * k - 1), y * (h * k - 1)) for x, y in P], fill=color + (a,)); return im.resize((int(w), int(h)), Image.LANCZOS)
def ground(w, h, glow=(.75, .2)):
    y, x = np.mgrid[0:h, 0:w].astype('f4'); d = np.hypot((x / w - glow[0]) * 1.1, (y / h - glow[1]) * h / w * 1.9); t = np.clip(1 - d / .85, 0, 1)[..., None] ** 1.4; im = Image.fromarray((np.array(DEEP) * (1 - t) + np.array((31, 88, 165)) * t + np.random.default_rng(1).normal(0, .8, (h, w, 1))).clip(0, 255).astype('u1')).convert('RGBA')
    for s, cx, cy in ((h * 1.5, .8, .45), (h * 1.05, .8, .45)): a = shield(s, (255, 255, 255), 13); im.alpha_composite(a, (max(0, int(w * cx - a.width / 2)), 0), (max(0, int(a.width / 2 - w * cx)), max(0, int(a.height / 2 - h * cy))))
    return im
def lines(d, t, f, w):
    L = ['']
    for x in t.split(): L[-1:] = [f'{L[-1]} {x}'.strip()] if d.textlength(f'{L[-1]} {x}'.strip(), font=f) <= w else [L[-1], x]
    return [l for l in L if l]
def text(im, xy, t, size, weight=600, color=(255, 255, 255), width=9999, gap=1.16):
    d = ImageDraw.Draw(im); f = font(size, weight); L = lines(d, t, f, width); [d.text((xy[0], xy[1] + i * size * gap), l, font=f, fill=color) for i, l in enumerate(L)]; return xy[1] + len(L) * size * gap
def chip(t, size=26): f = font(size, 750); w = int(f.getlength(t) + size * 1.4); im = box((w, int(size * 1.62)), GOLD, int(size * .8)); ImageDraw.Draw(im).text((w / 2, size * .8), t, font=f, fill=NAVY, anchor='mm'); return im
def shadow(im, at, size, r, blur=18, a=120): s = Image.new('RGBA', im.size, (0, 0, 0, 0)); ImageDraw.Draw(s).rounded_rectangle([at[0], at[1] + blur * .6, at[0] + size[0], at[1] + size[1] + blur * .6], r, fill=(4, 12, 28, a)); im.alpha_composite(s.filter(ImageFilter.GaussianBlur(blur)))
CREST = Image.open(f'{ST}/spin/000.png').convert('RGBA'); CREST = CREST.crop(CREST.getbbox())
def qr(url, size, crest=True, pad=.075, r=.07):
    """A code with the crest in it, on a white card. Counts as made only when it can be read back."""
    q = segno.make(url, error='h' if crest else 'm', micro=False); n = q.symbol_size(border=0)[0]; s = int(size * (1 - 2 * pad)); k = max(1, math.ceil(s / n)); m = np.array(Image.fromarray((np.array([[c for c in row] for row in q.matrix]) > 0)).resize((n * k, n * k), Image.NEAREST)); a = np.where(m[..., None], np.array(NAVY, 'u1'), np.array((255, 255, 255), 'u1')).astype('u1')
    im = Image.new('RGBA', (size, size), (255, 255, 255, 255)); im.paste(Image.fromarray(a).resize((s, s), Image.LANCZOS if s % n else Image.NEAREST), ((size - s) // 2,) * 2)
    if crest: c = CREST.copy(); c.thumbnail((size * .2, size * .2), Image.LANCZOS); b = shield(c.height * 1.3, (255, 255, 255)); im.alpha_composite(b, ((size - b.width) // 2, (size - b.height) // 2)); im.alpha_composite(c, ((size - c.width) // 2, (size - c.height) // 2))
    got = cv2.QRCodeDetector().detectAndDecode(np.array(im.convert('RGB').resize((600, 600), Image.LANCZOS)))[0]; assert got == url, (url, got); return rounded(im, int(size * r))
def save(im, f, q=88): os.makedirs(os.path.dirname(f'{OUT}/{f}'), exist_ok=True); im.save(f'{OUT}/{f}', quality=q, method=6) if f.endswith('webp') else im.quantize(48, method=Image.Quantize.FASTOCTREE).save(f'{OUT}/{f}', optimize=True)
def frame(film, t, size=(1920, 1080)): r = subprocess.run(['ffmpeg', '-loglevel', 'error', '-ss', str(t), '-i', f'{ST}/out/{film}.mp4', '-frames:v', '1', '-vf', f'scale={size[0]}:{size[1]}:flags=lanczos', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], capture_output=True).stdout; return Image.frombytes('RGB', size, r)

def banner():
    W, H, N = 1600, 640, 120; im = ground(W, H, (.72, .3))
    def device(f, x, y, w, h, bar, r): p = Image.open(f'{ST}/shots/{f}').convert('RGB'); p = p.resize((w, int(p.height * w / p.width)), Image.LANCZOS).crop((0, 0, w, h)); shadow(im, (x - bar, y - bar), (w + 2 * bar, h + 2 * bar), r + bar, 26, 150); im.alpha_composite(box((w + 2 * bar, h + 2 * bar), (11, 18, 34) if bar > 3 else (255, 255, 255), r + bar), (x - bar, y - bar)) if x + w + bar <= W else None; im.alpha_composite(rounded(p, r), (x, y), (0, 0, min(w, W - x), min(h, H - y)))
    device('principal/0001.jpg', 830, 64, 800, 475, 0, 14); phones = sorted(f for f in os.listdir(f'{ST}/shots/parent') if f.endswith('.jpg')); device('parent/' + phones[2], 1180, 190, 208, 450, 8, 24)
    text(im, (64, 332), 'Okatana', 96, 850); text(im, (68, 436), 'Secondary School', 46, 600, GOLD); text(im, (68, 508), 'The website and the portal for teachers, learners, parents, the principal and the hostel.', 27, 450, (222, 232, 247), 620, 1.28)
    F = []
    for i in range(N):
        b = im.copy(); c = Image.open(f'{ST}/spin/{i * 120 // N:03d}.png').convert('RGBA'); c = c.resize((256, int(c.height * 256 / c.width)), Image.LANCZOS); b.alpha_composite(c, (40, 36)); p = Image.open(f'{ST}/sprites/wave-0-{(i * 84 * 3 // N) % 84:03d}.png').convert('RGBA').resize((330, 424), Image.LANCZOS); b.alpha_composite(p, (1290, 250), (0, 0, 310, 390)); F.append(rounded(b, 26))
    os.makedirs(OUT, exist_ok=True); F[0].save(f'{OUT}/banner.webp', save_all=True, append_images=F[1:], duration=70, loop=0, quality=72, method=4, minimize_size=False); save(F[0], 'banner-still.webp', 90); print('banner', os.path.getsize(f'{OUT}/banner.webp') // 1024, 'KB')

CUT = [('tour', 1.4, 3.2), ('marks', 32, 2.6), ('teacher', 14, 2.2), ('principal', 21, 2.4), ('staff', 29, 2.6), ('parent', 37, 2.6), ('learner', 22, 2.2), ('hostel', 21, 2), ('demo', 10, 2.4), ('tate-pasi', 27.5, 2.6), ('tour', 55.5, 3)]
def trailer():
    FPS, S = 12, (960, 540); F = []
    for film, a, n in CUT:
        r = subprocess.run(['ffmpeg', '-loglevel', 'error', '-ss', str(a), '-t', str(n), '-i', f'{ST}/out/{film}.mp4', '-vf', f'fps={FPS},scale={S[0]}:{S[1]}:flags=lanczos', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], capture_output=True).stdout; A = list(np.frombuffer(r, 'u1').reshape(-1, S[1], S[0], 3))
        if F: k = 4; F[-k:] = [cv2.addWeighted(F[-k + i], 1 - (i + 1) / (k + 1), A[i], (i + 1) / (k + 1), 0) for i in range(k)]; A = A[k:]
        F += A
    I = [Image.fromarray(f) for f in F]; I[0].save(f'{OUT}/trailer.webp', save_all=True, append_images=I[1:], duration=round(1000 / FPS), loop=0, quality=52, method=4); print('trailer', len(I), os.path.getsize(f'{OUT}/trailer.webp') // 1024, 'KB')

AT = {'tour': 39.5, 'first-sign-in': 41, 'marks': 157, 'teacher': 15.5, 'parent': 29, 'learner': 26, 'principal': 27.5, 'demo': 16, 'hostel': 24.5, 'email': 42.5, 'staff': 44, 'website': 26, 'chat': 14, 'tate-pasi': 36}
BOOK = [('teacher', 'Booklet for teachers', 'First sign-in, tasks and marks, attendance, messages, record sheet'), ('parent', 'Booklet for parents', 'Marks, attendance, messages and hostel leave on your phone'), ('learner', 'Booklet for learners and the LRC', 'Timetable, handing in work, marks, the LRC page'), ('principal', 'Booklet for the principal', 'Staff who leave or join, codes, notices, demo mode'), ('hostel', 'Booklet for the hostel', 'Roll call, leave, rooms and beds'), ('email', 'Booklet for school email', 'Okatana Mail on the web and on a Windows computer'), ('demo', 'Demo mode: who does what', 'The role of every practice user, and what to try')]
def cards():
    for g in G:
        W, H = 1000, 800; im = ground(W, H, (.2, 1.0)); f = frame(g['id'], AT[g['id']], (1000, 562)); im.paste(f, (0, 0)); ImageDraw.Draw(im).rectangle([0, 562, W, 567], fill=GOLD); m, s = divmod(round(g['seconds']), 60)
        d = Image.new('RGBA', im.size, (0, 0, 0, 0)); e = ImageDraw.Draw(d); e.ellipse([436, 196, 564, 324], fill=GOLD + (236,), outline=(255, 255, 255, 255), width=5); e.polygon([(483, 226), (483, 294), (539, 260)], fill=NAVY + (255,)); im.alpha_composite(d)
        q = qr(f"{SITE}/guide/{g['id']}", 196, False); im.alpha_composite(q, (W - 218, H - 215)); c = chip(WHO[g['role']]); im.alpha_composite(c, (36, 592)); text(im, (36 + c.width + 18, 594), f'{m}:{s:02d} with sound', 28, 550, (205, 220, 242)); text(im, (36, 646), g['title'], 50, 800, width=720, gap=1.06); save(rounded(im, 28), f"films/{g['id']}.webp", 84)
    for i, t, a in BOOK + [('training', 'PowerPoint for a training', 'Slides with speaker notes and moving pictures')]:
        W, H = 1000, 420; im = ground(W, H, (.1, .1)); p = Image.open(f'{ROOT}/public/guide/booklets/{i}.webp').convert('RGB'); h = 340 if i != 'training' else 155; w = p.width * h // p.height; x, y = 40, (H - h) // 2; shadow(im, (x, y), (w, h), 8, 12); im.alpha_composite(rounded(p.resize((w, h), Image.LANCZOS), 6), (x, y)); x += w + 40; w = W - x - 262
        if i == 'training': u = f'{MEDIA}/okatana-portal-training.pptx'; n = '25 slides'; kb = os.path.getsize(f'{ST}/deck/okatana-portal-training.pptx')
        else: u = f'{SITE}/guide/booklets/okatana-portal-{i}.pdf'; z = f'{ROOT}/public/guide/booklets/okatana-portal-{i}.pdf'; n = f'PDF, {len(PdfReader(z).pages)} pages'; kb = os.path.getsize(z)
        y = text(im, (x, 62), t, 44, 800, width=w, gap=1.08); y = text(im, (x, y + 14), a, 30, 450, (222, 232, 247), w, 1.22); text(im, (x, H - 78), f'{n}, {kb / 1048576:.1f} MB', 28, 650, GOLD); im.alpha_composite(qr(u, 210, False), (W - 242, (H - 210) // 2)); save(rounded(im, 26), f'booklets/{i}.webp', 88)
    for i, t, c, k in (('open', 'Open the portal', GOLD, NAVY), ('watch', 'Watch the films', SKY, (255, 255, 255)), ('print', 'Print a booklet', BLUE, (255, 255, 255)), ('demo', 'Try the demo', NAVY, (255, 255, 255))):
        b = box((440, 104), c, 30); s = shield(54, k); b.alpha_composite(s, (34, 25)); f = font(40, 750); ImageDraw.Draw(b).text((106, 51), t, font=f, fill=k, anchor='lm'); save(b, f'button-{i}.png')
    way()

def shot(name, part): return Image.open(f'{ST}/shots/new/{name}.jpg').convert('RGB').crop(part)
def way():
    """How a mark travels: teacher, principal, family."""
    W, H = 1600, 620; im = ground(W, H, (.5, .1)); S = [('1', 'The teacher types it', 'In the harvest sheet of the class', shot('harvest', (560, 700, 1920, 1520))), ('2', 'The family sees it at once', 'On the phone, with the comment', shot('family', (0, 320, 975, 908))), ('3', 'One click fills the sheet', 'The NIED record sheet of the class', shot('record', (1080, 590, 2440, 1410)))]
    for i, (n, a, b, p) in enumerate(S):
        x, w, h = 56 + i * 512, 464, 280; p = p.resize((w, h), Image.LANCZOS); shadow(im, (x, 60), (w, h), 16, 20, 150); im.alpha_composite(rounded(p, 16), (x, 60)); s = shield(84, GOLD); im.alpha_composite(s, (x + w // 2 - s.width // 2, 300)); ImageDraw.Draw(im).text((x + w // 2, 339), n, font=font(46, 850), fill=NAVY, anchor='mm'); d = ImageDraw.Draw(im); d.text((x + w // 2, 432), a, font=font(38, 800), fill=(255, 255, 255), anchor='mm'); d.text((x + w // 2, 480), b, font=font(28, 450), fill=(205, 220, 242), anchor='mm')
        if i < 2: d.polygon([(x + w + 12, 182), (x + w + 12, 218), (x + w + 38, 200)], fill=GOLD)
    ImageDraw.Draw(im).text((W // 2, 560), 'The teacher gives as many tasks and tests as needed, and chooses which ones count.', font=font(30, 600), fill=GOLD, anchor='mm'); save(rounded(im, 26), 'way.webp', 88)

def codes():
    L = {'portal': f'{SITE}/portal', 'website': SITE, 'guide': f'{SITE}/guide', 'presentation': f'{MEDIA}/okatana-portal-training.pptx', 'email': 'https://okatanass.com/mail', 'github': 'https://github.com/fmsabisai/okatanasecondaryschool'} | {f"film-{g['id']}": f"{SITE}/guide/{g['id']}" for g in G} | {f'booklet-{i}': f'{SITE}/guide/booklets/okatana-portal-{i}.pdf' for i, _, _ in BOOK}
    for n, u in L.items(): save(qr(u, 560), f'qr/{n}.png')
    print(len(L), 'QR codes made and read back')
def words():
    """README.md"""
    import subprocess as sp; J = json.loads(sp.run(['node', '-e', "import('./src/data/people.js').then(async p => { const fs = await import('node:fs'); const t = fs.readFileSync('src/data/guide.js', 'utf8'); const a = t.indexOf('export const QUESTIONS'), b = t.indexOf('\\n];', a) + 3; const q = await import('data:text/javascript,' + encodeURIComponent(t.slice(a, b))); console.log(JSON.stringify({ people: p.PEOPLE, q: q.QUESTIONS })) })"], capture_output=True, text=True, cwd=ROOT, check=True).stdout)
    D = '.github/readme'; book = lambda i: f'{SITE}/guide/booklets/okatana-portal-{i}.pdf'; deck = f'{MEDIA}/okatana-portal-training.pptx'; steps = lambda g: sum(len(c['steps']) for c in g['chapters'])
    def grid(cells): return '<table>\n' + '\n'.join('<tr>\n' + '\n'.join(f'<td width="50%" valign="top">{c}</td>' for c in cells[i:i + 2]) + '\n</tr>' for i in range(0, len(cells), 2)) + '\n</table>'
    def codes_row(L, w): return '<tr>' + ''.join(f'<td align="center" width="{w}%"><a href="{u}"><img src="{D}/qr/{n}.png" width="150" alt="QR code: {t}"></a><br><b>{t}</b></td>' for n, t, u in L) + '</tr>'
    order = ['tour', 'marks', 'first-sign-in', 'teacher', 'parent', 'learner', 'principal', 'staff', 'hostel', 'email', 'website', 'chat', 'tate-pasi', 'demo']; F = {g['id']: g for g in G}; R = dict(principal=('principal', 'principal'), admin=('principal', 'principal'), teacher=('teacher', 'teacher'), learner=('learner', 'learner'), lrc=('learner', 'learner'), parent=('parent', 'parent'), hostel=('hostel', 'hostel'))
    films = grid([f"<a href=\"{SITE}/guide/{i}\"><img src=\"{D}/films/{i}.webp\" width=\"100%\" alt=\"Film: {F[i]['title']}. Press to watch, or scan the QR code.\"></a><br>{F[i]['about']}<br><a href=\"{SITE}/guide/{i}\"><b>Watch it, with all {steps(F[i])} steps in pictures</b></a>" for i in order])
    books = grid([f'<a href="{deck if i == "training" else book(i)}"><img src="{D}/booklets/{i}.webp" width="100%" alt="{t}. Press to open, or scan the QR code."></a>' for i, t, _ in BOOK + [('training', 'PowerPoint for a training', '')]])
    who = '\n'.join(f"| **{p['name']}** | {p['place']} | {p['does']} | [Film]({SITE}/guide/{R[p['id']][0]}) | [Booklet]({book(R[p['id']][1])}) |" for p in J['people'] if p['id'] in R)
    faq = '\n'.join(f"<details><summary><b>{x['q']}</b></summary><br>{x['a']}</details>" for x in J['q'])
    every = [(f'film-{i}', F[i]['title'], f'{SITE}/guide/{i}') for i in order] + [(f'booklet-{i}', t, book(i)) for i, t, _ in BOOK]; rows = '\n'.join(codes_row(every[i:i + 4], 25) for i in range(0, len(every), 4))
    open(f'{ROOT}/README.md', 'w').write(f"""<p align="center"><a href="{SITE}"><picture><source media="(prefers-reduced-motion: reduce)" srcset="{D}/banner-still.webp"><img src="{D}/banner.webp" width="100%" alt="Okatana Secondary School: the website and the portal for teachers, learners, parents, the principal and the hostel. The school crest turns and Tate Pasi, the helper, waves."></picture></a></p>

<p align="center">
<a href="{SITE}/portal"><img src="{D}/button-open.png" height="46" alt="Open the portal"></a>&nbsp;
<a href="{SITE}/guide"><img src="{D}/button-watch.png" height="46" alt="Watch the films"></a>&nbsp;
<a href="#booklets-to-print"><img src="{D}/button-print.png" height="46" alt="Print a booklet"></a>&nbsp;
<a href="#try-everything-without-risk"><img src="{D}/button-demo.png" height="46" alt="Try the demo"></a>
</p>

This is the home of **[okatanasecondaryschool.web.app](https://okatanasecondaryschool.web.app)**, the website of Okatana Secondary School in Oshana, Namibia. Everybody can read the notices, the timetables and the staff page. Behind the login, teachers enter marks, learners and parents see them at once on their phone, and the principal receives the record sheets at the end of the year.

Point the camera of your phone at a code:

<table>
{codes_row([('website', 'Website', SITE), ('portal', 'Portal', SITE + '/portal'), ('guide', 'Guide and films', SITE + '/guide'), ('presentation', 'PowerPoint', deck), ('email', 'School email', 'https://okatanass.com/mail')], 20)}
</table>

## See it move

<p align="center"><a href="{SITE}/guide/tour"><picture><source media="(prefers-reduced-motion: reduce)" srcset="{D}/films/tour.webp"><img src="{D}/trailer.webp" width="100%" alt="Moving pictures from the films: a teacher enters a mark, and a parent sees it on the phone."></picture></a><br><a href="{SITE}/guide/tour"><b>Watch the portal in one minute, with sound</b></a></p>

## How a mark reaches the family

<p align="center"><a href="{SITE}/guide/marks"><img src="{D}/way.webp" width="100%" alt="One: the teacher types the mark in the harvest sheet of the class. Two: the family sees it at once on the phone. Three: one click fills the NIED record sheet, which goes to the principal at the end of the year."></a></p>

## {len(order)} short films

Press a picture to watch, or scan its code. All films have a voice and subtitles. The people and the marks in them are invented.

{films}

## Booklets to print

On the letterhead of the school, with a picture of every step. Press a card to open it, or scan its code.

{books}

## Who finds what

| Who | Where | What they do there | See | Print |
|---|---|---|:-:|:-:|
{who}

Not sure? Ask **Tate Pasi**, the helper in the corner of the [website](https://okatanasecondaryschool.web.app). He answers from information that the school has checked, and shows the right film.

## Try everything without risk

The **demo mode** is a second school with invented people: a principal, ten teachers, ten learners, three members of the LRC, two parents, the office and the hostel. It has its own database, so real learners and real marks are never touched.

1. The principal opens **Demo mode** in the Principal's Hub and switches it on.
2. Print the cards there, and give one to each tester. The passwords are only on these cards.
3. Testers open the [sign-in page](https://okatanasecondaryschool.web.app/portal/login) and press **Open the demo**.
4. When the test is over, the principal switches it off. The practice users are gone at once.

<p align="center"><a href="{SITE}/guide/demo"><b>Watch how it works</b></a> or <a href="{book('demo')}"><b>print who does what</b></a></p>

## Before the start

For the meeting with the principal there is a clip, three messages for WhatsApp, and a list of what is needed before the portal opens: [docs/principal](docs/principal/README.md).

## Questions

{faq}

<details>
<summary><b>All QR codes, to print or to share</b></summary><br>

<table>
{rows}
</table>

</details>

---

<details>
<summary><b>For developers</b></summary><br>

React 18 and Vite, with Firebase for accounts, data and hosting on the free plan. [docs/DEVELOPERS.md](docs/DEVELOPERS.md) explains the parts, the rules, the tests and how to publish.

```
npm install
npx vite                                # the website on your computer
npm test                                # the data layer
npm run test:rules                      # the security rules, needs Java
bash tests/publish.sh                   # tests first, then publishes
python docs/readme/make.py              # the pictures and the text of this page
```

Every push builds a copy on [GitHub Pages](https://fmsabisai.github.io/okatanasecondaryschool/), which also holds the films. Icons: [Phosphor](https://phosphoricons.com) (MIT). Satellite map: Esri World Imagery.

</details>

<p align="center"><b>Okatana Secondary School</b><br>Ekuku, Okatana, Oshana Region, Namibia<br><a href="tel:+26465221310">065 221 310</a> | <a href="https://wa.me/264811242326">WhatsApp +264 81 124 2326</a> | <a href="mailto:info@okatanass.com">info@okatanass.com</a></p>
"""); print('README', os.path.getsize(f'{ROOT}/README.md') // 1024, 'KB')
if __name__ == '__main__': [f() for n, f in dict(banner=banner, trailer=trailer, cards=cards, qr=codes, way=way, words=words).items() if (not sys.argv[1:] and n != 'way') or n in sys.argv[1:]]
