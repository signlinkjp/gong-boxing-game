from pathlib import Path
import base64,json
p=Path(__file__).resolve().parent
assets={k:'data:image/'+('jpeg' if k=='arena' else 'webp')+';base64,'+base64.b64encode((p/(k+('.jpg' if k=='arena' else '.webp'))).read_bytes()).decode() for k in ['arena','red','speed','power','gold','ref']}
(p/'index.html').write_text((p/'index.template.html').read_text().replace('__ASSETS__',json.dumps(assets,separators=(',',':'))))
