"""Render Boeing's sky billboard at four times its 88×31 display size."""
from math import sin, cos, tau, exp
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

OUT = Path(__file__).resolve().parents[1] / 'static/img/buttons'
W, H = 352, 124
# Upper sky from Charles O'Rear's Bliss (Windows XP wallpaper).
sky = Image.open(Path(__file__).with_name('boeing-bliss-sky.png')).convert('RGB')
billboard = Image.new("RGBA", (W, H))
ink = ImageDraw.Draw(billboard)
lettering = Image.open(Path(__file__).with_name('boeing-lettering.png')).convert('RGBA')
# Lower the wordmark by one display pixel and outline its actual letter shapes.
text_layer = Image.new('RGBA', (W, H))
text_layer.alpha_composite(lettering, (0, 4))
outline_mask = text_layer.getchannel('A').filter(ImageFilter.MaxFilter(7))
lettering = Image.new('RGBA', (W, H), '#c9e9f6')
lettering.putalpha(outline_mask)
lettering.alpha_composite(text_layer)
ink.rectangle((0,0,W-1,H-1),outline='#263e4a',width=3)
ink.rectangle((3,3,W-4,H-4),outline='#d7dfd9',width=1)
for x in (8,W-9):
    for y in (8,H-9):
        ink.ellipse((x-1,y-1,x+1,y+1),fill='#637880')

# Detailed original aircraft asset, photographed from directly underneath.
plane = Image.open(Path(__file__).with_name('boeing-aircraft.png')).convert('RGBA')
plane = plane.resize((600,400), Image.Resampling.LANCZOS)
# The blue gradient is sampled once from clear parts of Bliss.
background = Image.new('RGB', sky.size)
for y in range(H):
    row = [sky.getpixel((x,y)) for x in range(W)]
    blue = sorted(row, key=lambda rgb: rgb[0])[W//12]
    ImageDraw.Draw(background).line((0,y,W,y),fill=blue)
background = background.filter(ImageFilter.GaussianBlur(10))

# Use the approved green-background extraction, including its wispy edges.
source = Image.open(Path(__file__).with_name('boeing-clouds-green.png')).convert('RGB')
source = source.resize((W,H),Image.Resampling.LANCZOS)
cutout = Image.new('RGBA',(W,H))
for y in range(H):
    for x in range(W):
        r,g,b = source.getpixel((x,y))
        alpha = max(0,min(1,1-(g-max(r,b))/255))
        if alpha < .015:
            continue
        # Remove the green matte contribution from partially transparent edges.
        color = (round(min(255,r/alpha)),
                 round(max(0,min(255,(g-255*(1-alpha))/alpha))),
                 round(min(255,b/alpha)))
        cutout.putpixel((x,y),(*color,round(255*alpha)))

# Soft spatial masks keep each photographed cloud bank on its own layer.
centers = [(30,6),(164,18),(307,9),(93,62),(45,93),(176,102),(278,111),(341,72)]
layers = [Image.new('RGBA',(W,H)) for _ in centers]
for y in range(H):
    for x in range(W):
        r,g,b,alpha = cutout.getpixel((x,y))
        if not alpha:
            continue
        distances = [(x-cx)**2+(y-cy)**2 for cx,cy in centers]
        nearest = min(distances)
        weights = [exp(-(distance-nearest)/160) for distance in distances]
        total = sum(weights)
        for layer,weight in zip(layers,weights):
            value = round(alpha*weight/total)
            if value:
                layer.putpixel((x,y),(r,g,b,value))
background.save(OUT/'boeing-sky.png')
cutout.save(OUT/'boeing-clouds.png')
frames=[]
frame_count = 900
for i in range(frame_count):
    phase = tau*i/frame_count
    frame = background.convert('RGBA')
    for index,layer in enumerate(layers):
        # Independently phased motion returns smoothly to the opening pose.
        delay=index*.83
        dx=(4+index%3*1.5)*(sin(phase+delay)-sin(delay))
        dy=.7*(cos(phase+delay)-cos(delay))
        drift=layer.transform((W,H),Image.Transform.AFFINE,(1,0,-dx,0,1,-dy),
                              Image.Resampling.BICUBIC)
        frame.alpha_composite(drift)
    if 130 <= i <= 310:
        progress=(i-130)/180
        x=W+4-progress*(W+plane.width+8)
        y=(H-plane.height)/2
        # Sample fractional positions without rounding the flight path.
        flyover=plane.transform((W,H),Image.Transform.AFFINE,(1,0,-x,0,1,-y),
                               Image.Resampling.BICUBIC)
        frame.alpha_composite(flyover)
    frame.alpha_composite(billboard)
    frame = frame.filter(ImageFilter.GaussianBlur(1.4))  # 0.35px at 88×31.
    frame.alpha_composite(lettering)
    frames.append(frame.convert('RGB'))
# One palette sampled across the pass keeps sky and underside colors stable.
sample=Image.new('RGB',(W,H*5))
for row,index in enumerate((0,150,190,230,270)):
    sample.paste(frames[index],(0,H*row))
palette=sample.quantize(colors=248)
indexed=[f.quantize(palette=palette,dither=Image.Dither.NONE) for f in frames]
frames[0].save(OUT/'boeing.png')
indexed[0].save(OUT/'boeing.gif',save_all=True,append_images=indexed[1:],duration=20,loop=0,optimize=True)
