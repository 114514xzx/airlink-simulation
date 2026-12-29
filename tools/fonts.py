from pathlib import Path
from fontTools import subset
root=Path(__file__).resolve().parent.parent
text=''.join(f.read_text(encoding='utf-8') for f in (root/'src').glob('*.js*'))
import json
text+=''.join(p[0] for p in json.loads((root/'assets/streets.json').read_text(encoding='utf-8'))['places'])
text+=''.join(p[0] for p in json.loads((root/'assets/city.json').read_text(encoding='utf-8'))['labels'])
cjk={ord(c) for c in text if ord(c)>=0x3000}
out=root/'assets/fonts'
out.mkdir(exist_ok=True)
src=root/'tools/node_modules/@fontsource-variable/noto-sans-sc'
css=''
for f in sorted((src/'files').glob('*wght*.woff2')):
 font=subset.load_font(str(f),subset.Options())
 chars=cjk.intersection(font.getBestCmap())
 if not chars: continue
 cjk-=chars
 opt=subset.Options()
 opt.flavor='woff2'
 sel=subset.Subsetter(options=opt)
 sel.populate(unicodes=chars)
 sel.subset(font)
 subset.save_font(font,str(out/f.name),opt)
 css+="@font-face{font-family:NotoLocal;font-style:normal;font-weight:100 900;font-display:swap;src:url('./"+f.name+"') format('woff2');unicode-range:"+','.join('U+%X'%c for c in chars)+'}\n'
(out/'cn.css').write_text(css)
(out/'LICENSE').write_bytes((src/'LICENSE').read_bytes())
print(cjk,len(css))

