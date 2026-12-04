from pathlib import Path
import base64,json
p=Path(__file__).resolve().parent
assets={k:'data:image/'+('jpeg' if k=='arena' else 'webp')+';base64,'+base64.b64encode((p/(k+('.jpg' if k=='arena' else '.webp'))).read_bytes()).decode() for k in ['arena','red','speed','power','gold','ref']}
html=(p/'index.template.html').read_text()
three=(p/'vendor/three.module.js').read_text().replace('export {','window.THREE = {',1)
boxer=(p/'src/boxer.js').read_text()
scene=(p/'src/scene3d.js').read_text()
html=html.replace('__ASSETS__',json.dumps(assets,separators=(',',':'))).replace('__THREE__',three).replace('__BOXER3D__',boxer).replace('__SCENE3D__',scene)
(p/'index.html').write_text(html)
