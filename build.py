from pathlib import Path
p=Path(__file__).resolve().parent
html=(p/'index.template.html').read_text()
three=(p/'vendor/three.module.js').read_text().replace('export {','window.THREE = {',1)
boxer=(p/'src/boxer.js').read_text()
scene=(p/'src/scene3d.js').read_text()
html=html.replace('__THREE__',three).replace('__BOXER3D__',boxer).replace('__SCENE3D__',scene)
(p/'index.html').write_text(html)
