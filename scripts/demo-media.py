"""Draws the local demo's photos and clips. Everything is generated here: no
real people, places or stock pictures. Needs Pillow, numpy and ffmpeg.
Run from the project root: python3 scripts/demo-media.py"""
import math, subprocess
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT, TESTS = Path("src/lib/local/fixtures"), Path("tests/e2e/fixtures")
rng = np.random.default_rng(7)

def sky(w, h, stops):
    ys = np.linspace(0, 1, h); pos = np.linspace(0, 1, len(stops)); c = np.array(stops, float)
    return np.repeat(np.stack([np.interp(ys, pos, c[:, i]) for i in range(3)], 1)[:, None], w, 1)

def ridge(w, base, amp, seed):
    r = np.random.default_rng(seed); x = np.arange(w) / w; y = np.zeros(w)
    for k in range(1, 9): y += np.sin(x * math.tau * k * r.uniform(.5, 1.3) + r.uniform(0, 9)) / k ** 1.15
    return (base + amp * y).astype(int)

def hill(px, line, color, fade=0):
    h, w, _ = px.shape; ys = np.arange(h)[:, None]; mask = ys >= line[None]
    shade = 1 - np.clip((ys - line[None]) / h, 0, 1)[..., None] * fade
    px[:] = np.where(mask[..., None], np.array(color, float) * shade, px)

def glow(px, x, y, r, color, power=1.0):
    h, w, _ = px.shape; yy, xx = np.mgrid[0:h, 0:w]; d = np.hypot(xx - x, yy - y) / r
    px += np.exp(-d ** 1.4)[..., None] * np.array(color, float) * power

def finish(px, grain=5):
    h, w = px.shape[:2]; yy, xx = np.mgrid[0:h, 0:w]
    v = 1 - .28 * (((xx / w - .5) ** 2 + (yy / h - .5) ** 2) * 2)
    return Image.fromarray(np.clip(px * v[..., None] + rng.normal(0, grain, (h, w, 1)), 0, 255).astype("uint8"))

def outdoors(w, h, stops, sun, hills, path=None, seed=1, shift=0.0, grain=5):
    px = sky(w, h, stops); glow(px, sun[0] * w, sun[1] * h, sun[2] * w, sun[3])
    for i, (base, amp, color) in enumerate(hills):
        hill(px, np.roll(ridge(w, base * h, amp * h, seed + i), int(shift * w * (i + 1) * .05)), color, .5)
    if path:
        yy = np.arange(h)[:, None] / h; t = np.clip((yy - path) / (1 - path), 0, 1)
        mid = .5 + .16 * np.sin(t * 3 + 1) * (1 - t); half = .012 + .3 * t ** 1.5; xx = np.arange(w)[None] / w
        px[:] = np.where((np.abs(xx - mid) < half)[..., None] & (yy > path)[..., None], px * .35 + np.array([176, 150, 128]) * .75, px)
    return finish(px, grain)

def desk(w, h, wood):
    px = np.ones((h, w, 3)) * np.array(wood, float); y = np.arange(h)[:, None]; x = np.arange(w)[None]
    px += (np.sin(y / 9 + np.sin(x / 210) * 3) * 5 + np.sin(y / 47 + x / 900) * 8)[..., None]
    glow(px, w * .15, h * .05, w * .8, [70, 58, 40]); return px

def shadowed(px, draw, blur=26, drop=22):
    base = Image.fromarray(np.clip(px, 0, 255).astype("uint8")).convert("RGBA"); top = Image.new("RGBA", base.size); draw(ImageDraw.Draw(top))
    sh = Image.new("RGBA", base.size); sh.paste((20, 12, 8, 130), mask=top.getchannel("A").point(lambda a: a * .5)); sh = sh.filter(ImageFilter.GaussianBlur(blur))
    base.alpha_composite(sh, (drop, drop)) if drop else base.alpha_composite(sh); base.alpha_composite(top)
    return np.asarray(base.convert("RGB"), float)

def book(w, h):
    def d(g):
        g.polygon([(w*.1,h*.2),(w*.49,h*.24),(w*.49,h*.82),(w*.1,h*.77)], fill=(247,240,226)); g.polygon([(w*.51,h*.24),(w*.9,h*.2),(w*.9,h*.77),(w*.51,h*.82)], fill=(241,232,214))
        for i in range(19):
            y = h * (.27 + i * .025)
            for side, a, b in ((0, .14, .45), (1, .55, .86)):
                x = w * a
                while x < w * b - 40:
                    n = rng.uniform(22, 80); g.line((x, y + side * 2, min(x + n, w * b), y + side * 2), fill=(105, 94, 88), width=6); x += n + 15
        g.rectangle((w*.495,h*.24,w*.505,h*.82), fill=(196,180,158))
    def mug(g):
        g.ellipse((w*.68,h*.01,w*.97,h*.01+w*.29), fill=(92,120,150)); g.ellipse((w*.705,h*.01+w*.025,w*.945,h*.01+w*.265), fill=(72,42,26))
    return finish(shadowed(shadowed(desk(w, h, (142, 98, 64)), d), mug))

def sketch(w, h, part=1.0, grain=5):
    lines = []
    for k in range(5): lines.append([(w*(.5+(.08+k*.055)*math.cos(t/40*math.tau)*(1+.12*math.sin(t*.7+k))), h*(.46+(.06+k*.045)*math.sin(t/40*math.tau))) for t in range(41)])
    for k in range(7): a = k/7*math.tau; lines.append([(w*.5+math.cos(a)*w*.3*t, h*.46+math.sin(a)*h*.26*t) for t in (0,.3,.6,1)])
    def d(g):
        g.rectangle((w*.1,h*.08,w*.9,h*.9), fill=(250,247,240))
        for i in range(12): g.ellipse((w*.085,h*(.12+i*.065),w*.115,h*(.12+i*.065)+w*.03), fill=(60,55,60))
        left = sum(len(l)-1 for l in lines) * part; tip = None
        for i, l in enumerate(lines):
            n = int(min(len(l)-1, max(0, left))); left -= len(l)-1
            if n > 0: g.line(l[:n+1], fill=[(124,92,214),(228,120,84),(64,140,118)][i%3], width=max(4,int(w*.008)), joint="curve"); tip = l[n]
        if tip: g.line((tip[0],tip[1],tip[0]+w*.2,tip[1]+h*.17), fill=(238,176,52), width=int(w*.03)); g.line((tip[0],tip[1],tip[0]+w*.02,tip[1]+h*.017), fill=(50,42,40), width=int(w*.014))
    return finish(shadowed(desk(w, h, (108, 116, 124)), d, blur=int(w*.02), drop=int(w*.015)), grain)

def bowl(w, h):
    def d(g):
        g.ellipse((w*.12,h*.18,w*.88,h*.18+w*.76), fill=(240,236,230)); g.ellipse((w*.17,h*.18+w*.05,w*.83,h*.18+w*.71), fill=(236,214,178))
        for _ in range(70):
            a, r = rng.uniform(0, math.tau), w*.27*math.sqrt(rng.uniform()); x, y, s = w*.5+math.cos(a)*r, h*.18+w*.38+math.sin(a)*r, rng.uniform(w*.02,w*.045)
            g.ellipse((x-s,y-s,x+s,y+s), fill=[(74,72,140),(206,54,66),(120,170,80),(250,206,96)][int(rng.integers(4))])
    return finish(shadowed(desk(w, h, (196, 178, 160)), d))

def weights(w, h):
    px = np.ones((h, w, 3)) * np.array([72., 82, 96]); glow(px, w*.7, h*.1, w*.8, [80, 70, 60])
    def d(g):
        g.rounded_rectangle((-60,h*.45,w+60,h*.95), 40, fill=(104,82,168))
        for y, c in ((.56,(44,46,54)),(.76,(58,60,70))):
            g.rounded_rectangle((w*.3,h*y,w*.7,h*y+w*.05), 20, fill=(176,180,190))
            for x in (.17,.68): g.rounded_rectangle((w*x,h*y-w*.09,w*(x+.15),h*y+w*.14), 26, fill=c)
    return finish(shadowed(px, d))

DAWN = [(74,86,146),(214,140,150),(250,198,142),(255,226,176)]; DAY = [(92,150,208),(160,200,228),(222,236,238)]
DUSK = [(24,28,66),(92,62,120),(222,112,98),(250,176,110)]
def lake(w, h, t=0.0, grain=5):
    px = sky(w, h, DUSK); glow(px, w*.62, h*.44, w*.2, [255,190,110]); hill(px, ridge(w, h*.45, h*.035, 11), (44,38,74), .3)
    top = int(h*.52); n = h - top; ys = np.arange(n)
    src = np.clip(top - 1 - ys + (np.sin(ys/7 + t*5) * ys*.03), 0, top-1).astype(int); px[top:] = px[src] * np.linspace(.8,.45,n)[:,None,None]
    s = np.sin(ys[:,None]/5 + np.arange(w)[None]/90 + t*4); px[top:] += ((s > .93) * 28)[..., None]
    return finish(px, grain)

RUN = [(.55,.03,(116,104,150)),(.62,.03,(86,98,112)),(.7,.02,(70,96,70))]
PHOTOS = {
  "run": lambda: outdoors(1200,1600,DAWN,(.66,.44,.24,[255,200,120]),RUN,.7),
  "trail": lambda: outdoors(1600,1200,DAY,(.2,.12,.3,[90,80,50]),[(.45,.05,(118,146,160)),(.58,.04,(84,126,96)),(.72,.03,(66,104,58))],.74,21),
  "book": lambda: book(1600,1200), "sketch": lambda: sketch(1200,1600), "bowl": lambda: bowl(1200,1200), "weights": lambda: weights(1200,1600), "lake": lambda: lake(1600,1067),
  "hills": lambda: outdoors(1200,1500,DUSK,(.4,.5,.2,[255,170,90]),[(.6,.04,(70,50,100)),(.72,.03,(40,34,70)),(.84,.03,(24,22,44))],None,40),
}
def thumb(im, name):
    s = min(im.size); l, t = (im.width-s)//2, (im.height-s)//2; im.crop((l,t,l+s,t+s)).resize((400,400), Image.LANCZOS).save(OUT/f"{name}-t.jpg", quality=72, optimize=True)
def clip(name, w, h, seconds, frame, fps=30):
    p = subprocess.Popen(["ffmpeg","-y","-loglevel","error","-f","rawvideo","-pix_fmt","rgb24","-s",f"{w}x{h}","-r",str(fps),"-i","-","-f","lavfi","-i",f"sine=frequency=220:duration={seconds}",
      "-filter:a","volume=0.05","-c:v","libx264","-profile:v","main","-pix_fmt","yuv420p","-b:v","1700k","-maxrate","2000k","-bufsize","3000k","-c:a","aac","-b:a","96k","-shortest","-movflags","+faststart","-map_metadata","-1",str(OUT/f"{name}.mp4")], stdin=subprocess.PIPE)
    for i in range(int(seconds*fps)):
        im = frame(i/fps); p.stdin.write(im.tobytes())
        if i == int(.6*fps): thumb(im, name)
    p.stdin.close(); assert p.wait() == 0

if __name__ == "__main__":
    for name, make in PHOTOS.items():
        im = make(); im.save(OUT/f"{name}.jpg", quality=80, optimize=True); thumb(im, name)
    half = lambda im, s: im.resize(s, Image.BILINEAR)
    clip("clip-run", 720, 1280, 6, lambda t: half(outdoors(360,640,DAWN,(.66,.44+.004*math.sin(t*9),.24,[255,200,120]),RUN,.7,shift=t,grain=2),(720,1280)))
    clip("clip-lake", 1280, 720, 8, lambda t: half(lake(640,360,t,2),(1280,720)))
    clip("clip-sketch", 720, 1280, 5, lambda t: half(sketch(360,640,min(1,.05+t/4.6),2),(720,1280)))
    def ff(*a): subprocess.run(["ffmpeg","-y","-loglevel","error",*a], check=True)
    # Test inputs: too long and tagged with a (made-up) place and date; WebM; large 1080p.
    ff("-f","lavfi","-i","testsrc=s=320x240:r=30:d=21","-f","lavfi","-i","sine=d=21","-c:v","libx264","-pix_fmt","yuv420p","-crf","34","-c:a","aac","-b:a","32k","-metadata","location=+10.0000+020.0000/","-metadata","creation_time=2026-01-02T03:04:05Z",str(TESTS/"long.mp4"))
    ff("-f","lavfi","-i","testsrc=s=320x240:r=30:d=3","-c:v","libvpx-vp9","-b:v","120k",str(TESTS/"clip.webm"))
    ff("-f","lavfi","-i","testsrc2=s=1920x1080:r=60:d=3","-c:v","libx264","-pix_fmt","yuv420p","-crf","30","-metadata","location=+10.0000+020.0000/",str(TESTS/"big.mov"))
