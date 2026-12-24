# Split the mockup layers into independently animatable HUD element sprites (coords from ui_kit/src/compose.py LAYOUT)
from PIL import Image
import json, os
K='/workspace/ui_kit/mockup/'; O='/workspace/motion/hud/assets/'
L={n:Image.open(K+n+'.png').convert('RGBA') for n in ('layer0_game_plate','layer4_hud_content','layer5_hud_text')}
crops={ # name: (layer, x0,y0,x1,y1)
 'plate':('layer0_game_plate',0,0,1920,1080),
 'minimap_map':('layer4_hud_content',34,768,312,1046),
 'side_btns':('layer4_hud_content',336,860,384,1058),
 'prod_icons':('layer4_hud_content',956,864,1134,920),
 'cmd_tabs_bg':('layer4_hud_content',1500,752,1882,786),
 't_emblem':('layer5_hud_text',32,27,92,87),
 't_crest_sub':('layer5_hud_text',100,60,344,86),
 't_wonder':('layer5_hud_text',660,88,1260,114),
 't_res_lab0':('layer5_hud_text',1348,46,1526,70),
 't_res_lab1':('layer5_hud_text',1528,46,1706,70),
 't_res_lab2':('layer5_hud_text',1708,46,1890,70),
 't_alert1':('layer5_hud_text',24,124,378,172),
 't_alert2':('layer5_hud_text',24,188,378,236),
 't_alert3':('layer5_hud_text',24,252,378,300),
 't_groups':('layer5_hud_text',398,766,782,810),
 't_sel_title':('layer5_hud_text',612,834,950,888),
 't_sel_stats':('layer5_hud_text',612,936,950,1056),
 't_prod':('layer5_hud_text',956,836,1140,1000),
 't_cmd_tabs':('layer5_hud_text',1500,752,1882,786),
 't_cmd_footer':('layer5_hud_text',1500,1028,1882,1054),
 't_tip':('layer5_hud_text',1140,786,1454,944),
}
os.makedirs(O,exist_ok=True); meta={}
for n,(l,*b) in crops.items():
    im=L[l].crop(tuple(b))
    if n!='plate': im.save(O+n+'.png')
    if n=='plate': im.convert('RGB').save(O+'plate.jpg',quality=95)
    meta[n]=b
json.dump(meta,open(O+'crops.json','w'),indent=1); print(len(meta),'crops')
