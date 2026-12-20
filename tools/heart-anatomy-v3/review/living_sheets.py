from PIL import Image, ImageDraw, ImageFont, ImageOps
from pathlib import Path
import sys

root = Path('docs/living-heart')
sets = {
    'outside': ['front','front-left','left','back','front-right','right'],
    'details':['detail-right','detail-anterior','detail-crux','detail-pulmonary-veins'],
    'inside':['inside-right-atrium','inside-left-atrium','inside-right-ventricle','inside-left-ventricle'],
    'cuts':['four-chamber','short-axis'],
    'valves':['valve-mitral','valve-tricuspid','valve-aortic','valve-pulmonary'],
    'selected':['selected-lv']
}
out = root/'comparisons'
out.mkdir(exist_ok=True)
def font(n,bold=False):
    return ImageFont.truetype('C:/Windows/Fonts/segoeui'+('b' if bold else '')+'.ttf',n)
for label,shots in sets.items():
    if not all((root/'stage-1'/(s+'.png')).exists() for s in shots): continue
    cols = 1 if len(shots)<=2 else 2
    w,h = (1260,709) if label=='selected' else (685,814)
    size = (2*w+54)*cols+34,122+((len(shots)+cols-1)//cols)*(h+96)
    im = Image.new('RGB',size,'#fffdf8')
    draw = ImageDraw.Draw(im)
    draw.text((34,24),'CARDIOVANTA    /    LIVING HEART                                          '+label.upper(),font=font(40,True),fill='#72182d')
    draw.line((34,100,size[0]-34,100),fill='#bb9a87',width=2)
    for i,s in enumerate(shots):
        x,y=34+(i%cols)*(2*w+54),118+(i//cols)*(h+96)
        title=s.replace('detail-','').replace('inside-','').replace('valve-','').replace('-',' ').capitalize()
        for j,(stage,tag) in enumerate([('before','Before'),('stage-1','Stage 1')]):
            xx=x+(w+8)*j
            draw.text((xx,y),title+'    /    '+tag,font=font(29,True),fill='#4d312e')
            raw=Image.open(root/stage/(s+'.png')).convert('RGB')
            im.paste(raw.resize((w,h),Image.Resampling.LANCZOS),(xx,y+55))
    im.save(out/(label+'.jpg'),quality=93,subsampling=0)
    im.thumbnail((1400,1600))
    im.save('assets-source/work/'+label+'.jpg',quality=92)
