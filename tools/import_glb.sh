#!/bin/bash
# Copy concept GLBs into assets/models. Files that already use KHR_texture_basisu (KTX2) are copied as-is;
# files that still embed PNG/JPEG textures get resized to 512 and re-encoded as WebP. Originals are never touched.
# usage: tools/import_glb.sh /workspace/concepts/wave1_units/13_avian_orb_glider.glb [...]
set -e; cd "$(dirname "$0")/../assets/models"
for src in "$@"; do
  f=$(basename "$src")
  if python3 - "$src" <<'PY'
import json,struct,sys
d=open(sys.argv[1],'rb').read(); n=struct.unpack('<I',d[12:16])[0]; j=json.loads(d[20:20+n])
ext=j.get('extensionsUsed',[]); imgs=j.get('images',[])
sys.exit(0 if ('KHR_texture_basisu' in ext or not imgs) else 1)
PY
  then cp "$src" "$f"; echo "copied   $f ($(stat -c%s "$f") B)"
  else npx -y @gltf-transform/cli resize "$src" /tmp/_r.glb --width 512 --height 512 >/dev/null && npx -y @gltf-transform/cli webp /tmp/_r.glb "$f" --quality 80 >/dev/null; echo "resized  $f ($(stat -c%s "$f") B)"; fi
done
