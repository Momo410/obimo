"""Draws the Obimo logo: the name in Excalifont, with Peek looking out of the O and holding on with both hands.

Writes studio-wordmark.js (dock and installer), studio.svg, the README logo in .github and studio-setup/studio.ico.
Run it again after changing a shape: python tools/make-logo.py
Needs fonttools, brotli, shapely and pillow. --picture FILE also draws the pen paths, to check them.
"""
import json, math, random, sys
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools.pens.basePen import decomposeQuadraticSegment
from fontTools.pens.recordingPen import DecomposingRecordingPen
from shapely import affinity
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parent.parent
RED, INK, EYE = '#f2364f', 'currentColor', '#ffffff'
DARK = '#111111'
PEN = 150          # for the website, which finds its own middle. Everything else uses the pen of each letter
# One list per pen stroke, in font units, y up, in the order a hand would write them. They run through the middle of the letter's own
# line, so its pen can be narrow. A wide pen uncovers bits of the next curve too early, and the letter looks broken while it is written.
# The O gets its path from its own ring.
STROKES = {
 'b': [[(139,708),(134,665),(119,384),(102,209),(131,89),(244,33),(359,47),(445,99),(465,182),(433,244),(431,246),(335,279),(218,273),(179,233)]],
 'i': [[(105,277),(132,135),(133,33)], [(59,549),(165,487)]],
 'm': [[(94,275),(98,233),(106,41),(221,231),(264,295),(296,286),(299,236),(289,70),(339,116),(434,229),(507,318),(523,308),(565,92),(582,40)]],
 'o': [[(346,387),(134,297),(101,245),(113,95),(210,40),(307,38),(408,67),(495,140),(509,216),(459,286),(404,319),(373,315)]],
}

def smooth(points, step=22):
    """Catmull-Rom through the points, as short straight pieces."""
    p = [points[0], *points, points[-1]]
    out = []
    for a, b, c, d in zip(p, p[1:], p[2:], p[3:]):
        n = max(1, round(math.dist(b, c) / step))
        for i in range(n):
            t = i / n
            out.append(tuple(.5 * (2*b[k] + (c[k]-a[k])*t + (2*a[k]-5*b[k]+4*c[k]-d[k])*t*t + (3*b[k]-a[k]-3*c[k]+d[k])*t**3) for k in (0, 1)))
    return out + [points[-1]]

def glyph(char):
    """A letter as a shape, with its curves as short straight pieces."""
    pen = DecomposingRecordingPen(glyphs); glyphs[names[ord(char)]].draw(pen)
    out, points = Polygon(), []
    for op, args in pen.value:
        if op == 'moveTo': points = [args[0]]
        elif op == 'lineTo': points.append(args[0])
        elif op == 'qCurveTo':
            for q, end in decomposeQuadraticSegment(args):
                a = points[-1]
                points += [tuple((1-t)**2*a[k] + 2*(1-t)*t*q[k] + t*t*end[k] for k in (0, 1)) for t in (n/8 for n in range(1, 9))]
        elif len(points) > 2: out = out.symmetric_difference(Polygon(points).buffer(0))   # a hole lies inside its letter
    return out

def soft(shape, r):
    """Round every corner, inside and outside."""
    return shape.buffer(-r, quad_segs=12).buffer(2*r, quad_segs=12).buffer(-r, quad_segs=12)

def blob(x, y, rx, ry, seed, wobble):
    """A filled circle with a slow hand wobble."""
    r = random.Random(seed); waves = [(r.uniform(0, 6.28), r.uniform(.5, 1)) for _ in range(3)]
    hand = lambda a: wobble * sum(m * math.sin((n+2)*a + p) for n, (p, m) in enumerate(waves)) / 2
    return Polygon([(x + (rx+hand(a))*math.cos(a), y + (ry+hand(a))*math.sin(a)) for a in (math.radians(d) for d in range(0, 360, 5))]).buffer(0)

def curve(a, b, c, d, n=14):
    return [tuple((1-t)**3*a[k] + 3*(1-t)**2*t*b[k] + 3*(1-t)*t*t*c[k] + t**3*d[k] for k in (0, 1)) for t in (s/n for s in range(n+1))]

def peek(size=1.14, pen=82, small=False):
    """The O and who is in it: outer edge, hole, Peek and the hands as [shape, color]. Small sizes get bigger eyes, no smile and no hands."""
    out = affinity.scale(Polygon(glyph('O').exterior), size, size*.985, origin=(0, 0)).buffer(-190, quad_segs=24).buffer(190, quad_segs=24)
    x0, y0, x1, y1 = out.bounds
    out = soft(out.union(blob((x0+x1)/2, (y0+y1)/2, (x1-x0)/2, (y1-y0)/2, 3, 3)), 70)
    hole = soft(out.buffer(-pen, quad_segs=16), 90)
    x0, y0, x1, y1 = hole.bounds
    u, e = (x1-x0)/420, 1.28 if small else 1
    x, y = x0 + (x1-x0)*(.53 if small else .555), y0 + (y1-y0)*(.25 if small else .22)
    parts = [(blob(x, y, 172*u*(1.1 if small else 1), 206*u*(1.08 if small else 1), 3, 3), RED)]
    for ex, ey, r in ((x-58*u*e, y+88*u, 53*u*e), (x+58*u*e, y+94*u, 55*u*e)):
        parts += [(blob(ex, ey, r, r*1.05, 3, 1), EYE), (blob(ex-r*.28, ey+r*.26, r*.56, r*.58, 2, .5), DARK)]
    if not small:
        smile = curve((x-62*u, y-14*u), (x-34*u, y-50*u), (x+22*u, y-56*u), (x+58*u, y))
        parts.append((LineString(smile).buffer(12.5*u, quad_segs=12), DARK))
    hands = []
    for hx in () if small else (x-150*u, x+128*u):
        under = LineString([(hx, -2000), (hx, 2000)]).intersection(out.difference(hole))
        hy = min(part.bounds[3] for part in under.geoms) - 4      # the edge the hand holds
        hand = blob(hx, hy, 46*u, 43*u, 3, 2)
        fingers = unary_union([LineString([(hx+f, hy-30*u), (hx+f*1.05, hy-6*u)]).buffer(5.5*u) for f in (-15*u, 15*u)])
        hands += [(hand, RED), (fingers.intersection(hand), DARK)]
    return out, hole, [(affinity.rotate(s, -8, origin=(x, y)).intersection(hole), color) for s, color in parts], hands

def logo(gap=62, ink=0, **ring):
    """The whole name: the O, its hole, Peek, the hands, then every other letter with the place of its glyph."""
    out, hole, who, hands = peek(**ring)
    move = lambda s, x=0, y=0: affinity.translate(s, x, y)
    drop = glyph('O').bounds[1] - out.bounds[1] - 6
    x, letters = widths[names[ord('O')]][0], []
    for char in 'bimo':
        letters.append((char, move(glyph(char).buffer(ink) if ink else glyph(char), x), x)); x += widths[names[ord(char)]][0]
    shift = out.bounds[2] + gap - letters[0][1].bounds[0]
    return move(out, 0, drop), move(hole, 0, drop), *([(move(s, 0, drop), c) for s, c in part] for part in (who, hands)), [(c, move(s, shift), at + shift) for c, s, at in letters]

def rings(shape):
    """Every edge of a shape; holes run the other way round."""
    for part in getattr(shape, 'geoms', [shape]):
        if part.is_empty or part.geom_type != 'Polygon': continue
        part = part.simplify(1.2)
        for ring, way in [(part.exterior, True), *((r, False) for r in part.interiors)]:
            points = list(ring.coords)[:-1]
            yield points if ring.is_ccw == way else points[::-1]

def d(shape): return ''.join('M' + 'L'.join(f'{x:.0f} {-y:.0f}' for x, y in r) + 'Z' for r in rings(shape))
def paths(layers): return ''.join(f'<path fill="{c}" d="{d(s)}"/>' for s, c in layers)
def ring(o, hole, who, hands=(), name='inSmallO', mask=''):
    """The O as one group that can wobble. Peek can rise behind its edge, and the eyes can blink."""
    return (f'<clipPath id="{name}"><path d="{d(hole)}"/></clipPath><g class="o"><path fill="{INK}"{mask} d="{d(o)}"/><g clip-path="url(#{name})"><g class="peek">'
            f'{paths(who[:1])}<g class="eyes">{paths(who[1:5])}</g>{paths(who[5:])}</g></g>' + (f'<g class="hands">{paths(hands)}</g>' if hands else '') + '</g>')
def frame(shape, pad=10):
    x0, y0, x1, y1 = shape.bounds
    return f'{x0-pad:.0f} {-y1-pad:.0f} {x1-x0+2*pad:.0f} {y1-y0+2*pad:.0f}'

font = TTFont(ROOT / 'Excalifont-Regular.woff2')
glyphs, names, widths = font.getGlyphSet(), font.getBestCmap(), font['hmtx']

# 1. The name for the welcome and the installer, with the pen path of each letter. Points are x,y,x,y, y down.
out, hole, who, hands, rest = logo()
LEFT, TOP, BOTTOM = 40 - out.bounds[0], 830, 60
flat = lambda points, dx=0: [round(v) for x, y in points for v in (x + LEFT + dx, TOP - y)]
shape = lambda s: [flat(r) for r in rings(s)]
middle = list(out.buffer(-41).exterior.coords)[:-1]
top = max(range(len(middle)), key=lambda n: middle[n][1]); middle = middle[top:] + middle[:top+1]
middle = middle if Polygon(middle).exterior.is_ccw else middle[::-1]
def pen(s, lines):
    """How wide the pen has to be to reach every edge of the letter."""
    return round(2 * max(min(LineString(line).distance(Point(p)) for line in lines) for r in rings(s) for p in LineString([*r, r[0]]).segmentize(8).coords) + 2)
lines = {'O': [middle], **{c: [[(x+at, y) for x, y in smooth(stroke)] for stroke in STROKES[c]] for c, _, at in rest}}
letters = [{'shape': shape(s), 'pen': pen(s, lines[c]), 'strokes': [flat(line) for line in lines[c]]} for c, s in (('O', out.difference(hole)), *((c, s) for c, s, _ in rest))]
mark = {'width': round(rest[-1][1].bounds[2] + LEFT + 40), 'height': TOP + BOTTOM, 'pen': PEN, 'letters': letters,
        'hole': shape(hole), **{key: [{'fill': c, 'shape': shape(s)} for s, c in part] for key, part in (('peek', who), ('hands', hands))}}
# 2. The same name for the top of the panel, where it is small.
o2, h2, w2, _, r2 = logo(gap=66, ink=8, small=True, pen=98, size=1.18)
line = unary_union([o2.difference(h2), *(s for _, s, _ in r2)])
mark['small'] = f'<svg viewBox="{frame(line)}" aria-hidden="true">{ring(o2.difference(h2), h2, w2)}{paths([(unary_union([s for _, s, _ in r2]), INK)])}</svg>'
(ROOT / 'studio-wordmark.js').write_text(
    '/* Made by tools/make-logo.py from Excalifont (excalifont-license.txt). Points are x,y,x,y… */\nwindow.studioWordmark=' + json.dumps(mark, separators=(',', ':')) + ';\n', 'utf-8', newline='\n')

# 3. The logo for the README, black and white. It writes itself once, then Peek looks out, grabs the edge and blinks now and then.
#    Without CSS animations it is simply the finished logo.
WRITE, LIFT, at, masks = 1500, 22, 300, ''
pens = list(lines.values())
total = sum(LineString(s).length for strokes in pens for s in strokes)
box = frame(unary_union([out.difference(hole), *(s for _, s, _ in rest)]), 60)      # room for the wobble
x0, y0, w, h = box.split()
for n, strokes in enumerate(pens):
    masks += f'<mask id="m{n}" maskUnits="userSpaceOnUse" x="{x0}" y="{y0}" width="{w}" height="{h}">'
    for s in strokes:
        ms = LineString(s).length / total * WRITE
        line = 'L'.join(f'{x:.0f} {-y:.0f}' for x, y in s)
        masks += f'<path class="pen" pathLength="1" stroke-width="{letters[n]["pen"]}" style="animation-duration:{ms:.0f}ms;animation-delay:{at:.0f}ms" d="M{line}"/>'
        at += ms + LIFT
    masks += '</mask>'
css = f"""
.pen{{fill:none;stroke:#fff;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:1 2;animation:pen linear backwards}}
@keyframes pen{{0%{{opacity:0;stroke-dashoffset:1}}1%{{opacity:1}}}}
.o,.peek,.eyes{{transform-box:fill-box;transform-origin:center}}
.peek{{animation:up .42s cubic-bezier(.2,.85,.3,1) {at:.0f}ms backwards}}
@keyframes up{{from{{transform:translateY(110%)}}}}
.hands{{animation:grab .16s ease-out {at+420:.0f}ms backwards}}
@keyframes grab{{from{{opacity:0}}}}
.o{{animation:wobble .55s ease-in-out {at+500:.0f}ms}}
@keyframes wobble{{25%{{transform:rotate(-5deg) scale(1.05,.95)}}55%{{transform:rotate(3deg) scale(.97,1.03)}}80%{{transform:rotate(-1deg)}}}}
@media(prefers-reduced-motion:no-preference){{.eyes{{animation:blink 5s {at+1400:.0f}ms infinite}}}}
@keyframes blink{{0%,4%,8%,100%{{transform:none}}2%,6%{{transform:scaleY(.08)}}}}
"""
(ROOT / '.github').mkdir(exist_ok=True)
the_o = ring(out.difference(hole), hole, who, hands, 'inO', ' mask="url(#m0)"')
for name, color in (('light', DARK), ('dark', EYE)):
    ink = ''.join(f'<path fill="{INK}" mask="url(#m{n+1})" d="{d(s)}"/>' for n, (_, s, _) in enumerate(rest))
    (ROOT / f'.github/obimo-{name}.svg').write_text(
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{box}" color="{color}"><title>Obimo</title><style>{css}</style>{masks}'
        f'{the_o}{ink}</svg>\n', 'utf-8', newline='\n')

# 4. The icon: Peek in the O on a dark tile, so it shows on every taskbar.
def tile(small):
    out, hole, who, hands = peek(pen=84, small=small)
    x0, y0, x1, y1 = out.bounds; k = (850 if small else 760) / max(x1-x0, y1-y0)
    fit = lambda s: affinity.translate(affinity.scale(s, k, k, origin=((x0+x1)/2, (y0+y1)/2)), 512-(x0+x1)/2, -512-(y0+y1)/2)
    back = Polygon([(230, -230), (794, -230), (794, -794), (230, -794)]).buffer(230, quad_segs=24)
    return [(back, DARK), (fit(out.difference(hole)), EYE), *((fit(s), c) for s, c in who + hands)]
(ROOT / 'studio.svg').write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">{paths(tile(False))}</svg>\n', 'utf-8', newline='\n')

from PIL import Image, ImageChops, ImageDraw
def draw(layers, size):
    big = Image.new('RGBA', (1024, 1024))
    for s, color in layers:
        cut = Image.new('L', big.size)
        for r in rings(s): ImageDraw.Draw(cut).polygon([(x, -y) for x, y in r], fill=255 if Polygon(r).exterior.is_ccw else 0)
        big.paste(color, mask=cut)
    return big.resize((size, size), Image.LANCZOS)
sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256]
images = [draw(tile(n <= 40), n) for n in sizes]
images[-1].save(ROOT / 'studio-setup/studio.ico', sizes=[(n, n) for n in sizes], append_images=images[:-1])

if '--picture' in sys.argv:
    k = .5; size = (round(mark['width']*k), round(mark['height']*k))
    pairs = lambda f: [(f[i]*k, f[i+1]*k) for i in range(0, len(f), 2)]
    picture = Image.new('RGB', size, (10, 10, 10))
    for char, letter in zip('Obimo', letters):
        full, path = Image.new('L', size), Image.new('L', size)
        for n, c in enumerate(letter['shape']): ImageDraw.Draw(full).polygon(pairs(c), fill=0 if char in 'Obo' and n else 255)
        tip = ImageDraw.Draw(path); r = letter['pen']*k/2
        for s in letter['strokes']:
            tip.line(pairs(s), fill=255, width=round(letter['pen']*k))
            for x, y in pairs(s): tip.ellipse((x-r, y-r, x+r, y+r), fill=255)
        missing = ImageChops.subtract(full, path)
        print(f'{char} uncovered {sum(missing.histogram()[128:])/sum(full.histogram()[128:]):.2%}')
        picture.paste((237, 237, 237), mask=full); picture.paste((242, 54, 79), mask=missing)
        for s in letter['strokes']: ImageDraw.Draw(picture).line(pairs(s), fill=(50, 145, 255), width=2)
    picture.save(sys.argv[sys.argv.index('--picture')+1])
