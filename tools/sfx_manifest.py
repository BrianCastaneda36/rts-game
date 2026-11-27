#!/usr/bin/env python3
"""Write assets/sfx/manifest.json (sound basenames present). audio.js only fetches OPTIONAL sounds listed here,
so hooks for not-yet-delivered files stay silent with no 404s. Run after adding/removing sounds."""
import json, os
d = os.path.join(os.path.dirname(__file__), '..', 'assets', 'sfx')
names = sorted({os.path.splitext(f)[0] for f in os.listdir(d) if f.endswith(('.ogg', '.m4a'))})
json.dump(names, open(os.path.join(d, 'manifest.json'), 'w'), indent=0)
print(len(names), 'sounds')
