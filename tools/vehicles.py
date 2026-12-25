import bpy as b, math
from pathlib import Path
from mathutils import Vector
from math import pi
root=Path(__file__).resolve().parent.parent/'assets'
C=b.context
S=C.scene
S.render.engine='CYCLES'
S.cycles.samples=12
S.cycles.use_denoising=True
S.render.film_transparent=True
S.render.resolution_x=480
S.render.resolution_y=280
S.render.resolution_percentage=100
S.view_settings.view_transform='AgX'
S.view_settings.look='AgX - Medium High Contrast'
S.render.image_settings.file_format='PNG'
S.world.use_nodes=True
S.world.node_tree.nodes['Background'].inputs['Color'].default_value=(.52,.63,.8,1)
def mat(col,met=.1,rough=.36):
 m=b.data.materials.new(str(col))
 m.use_nodes=True
 v=m.node_tree.nodes['Principled BSDF']
 v.inputs['Base Color'].default_value=(*col,1)
 v.inputs['Metallic'].default_value=met
 v.inputs['Roughness'].default_value=rough
 return m
white=mat((.90,.94,1),.28)
silver=mat((.48,.57,.67),.54)
rubber=mat((.014,.019,.028),0,.68)
dark=mat((.045,.064,.088),.42)
glass=mat((.014,.056,.094),.65,.13)
aqua=mat((.018,.72,.62),.35)
blue=mat((.038,.36,.99),.15)
amber=mat((1,.33,.024))
amber2=mat((.98,.6,.16))
green=mat((.42,1,.71))
def start(target,eye,size):
 b.ops.object.select_all(action='SELECT')
 b.ops.object.delete(use_global=False)
 b.ops.object.camera_add(location=eye)
 cam=C.object
 cam.rotation_euler=(Vector(target)-Vector(eye)).to_track_quat('-Z','Y').to_euler()
 cam.data.type='ORTHO'
 cam.data.ortho_scale=size
 S.camera=cam
 for location,power,sz,co in [((3,-4,9),820,5,(1,.98,.94)),((-4,3,7),1050,4,(.61,.79,1)),((5,3,3),360,4,(.88,.94,1))]:
  b.ops.object.light_add(type='AREA',location=location)
  li=C.object
  li.data.energy=power
  li.data.size=sz
  li.data.color=co
  li.rotation_euler=(Vector(target)-li.location).to_track_quat('-Z','Y').to_euler()
def finish(m,r=0):
 o=C.object
 o.data.materials.append(m)
 if r:
  mod=o.modifiers.new('edge','BEVEL')
  mod.width=r
  mod.segments=4
  mod=o.modifiers.new('normal','WEIGHTED_NORMAL')
 return o
def box(p,d,m,r=.025,ang=0):
 b.ops.mesh.primitive_cube_add(size=1,location=p)
 o=C.object
 o.scale=d
 b.ops.object.transform_apply(location=False,rotation=False,scale=True)
 o.rotation_euler[2]=ang
 return finish(m,r)
def cyl(p,r,h,m,ax=0):
 b.ops.mesh.primitive_cylinder_add(vertices=48,radius=r,depth=h,location=p,rotation=(ax,0,0))
 return finish(m,min(r*.13,h*.2))
def beam(a,c,w,m):
 av,cv=Vector(a),Vector(c)
 o=box((av+cv)/2,(w,w,(cv-av).length),m,w*.3)
 o.rotation_euler=(av-cv).to_track_quat('Z','X').to_euler()
def render(name):
 S.render.filepath=str(root/(name+'.png'))
 b.ops.render.render(write_still=True)
def truck():
 start((0,0,1.65),(8,-14,7.25),8.85)
 box((0,0,.74),(7.1,2.1,.42),dark,.08)
 box((-.94,0,1.99),(5.35,2.35,2.19),white,.075)
 box((-.94,0,3.13),(5.3,2.3,.10),silver)
 box((-.94,0,3.19),(5.04,2.16,.045),dark)
 for x in (-2.55,-.96,.63):
  box((x,0,3.23),(1.5,1.94,.05),silver)
  for y in (-.47,.47):
   box((x,y,3.28),(.1,.45,.06),white)
  for y in (-.25,.25):
   box((x,y,3.28),(.72,.1,.06),white)
 box((-.94,-1.18,1.47),(5.34,.028,.25),aqua,.006)
 for x in [-3.49,1.62]:box((x,-1.183,2.0),(.065,.04,2.08),silver)
 for i in range(3):
  ob=box((-.90+i*.26,-1.2,2.24),(.17,.03,.66),aqua,.01)
  ob.rotation_euler[1]=.64
 box((2.73,0,1.37),(1.88,2.27,1.36),white,.165)
 box((2.65,0,2.16),(1.79,2.22,.92),glass,.155)
 box((2.6,0,2.66),(1.82,2.28,.19),white,.095)
 box((2.34,0,2.81),(1.15,2.05,.23),white,.113)
 box((1.97,0,2.04),(.39,2.26,1.24),white,.048)
 box((3.569,0,2.17),(.052,1.91,.65),glass)
 box((3.66,0,1.21),(.12,1.71,.7),dark)
 box((3.69,0,.77),(.21,2.28,.28),silver,.065)
 for z in (1.06,1.19,1.32,1.45):box((3.73,0,z),(.045,1.51,.026),silver)
 for y in (-1,1):
  box((3.69,y*.93,1.13),(.085,.32,.2),white)
  box((3.24,y*1.29,2.1),(.16,.14,.4),dark,.05)
  beam((3.05,y*1.05,2.38),(3.24,y*1.29,2.27),.068,dark)
  box((2.32,y*1.14,1.58),(.27,.04,.065),dark)
  box((.52,y*1,.69),(2.09,.25,.42),silver)
  for x in (-2.8,-1.69,2.62):
   cyl((x,y*1.029,.53),.524,.412,rubber,pi/2)
   cyl((x,y*1.237,.53),.315,.025,silver,pi/2)
   cyl((x,y*1.257,.53),.241,.031,dark,pi/2)
   cyl((x,y*1.28,.53),.144,.07,silver,pi/2)
   for i in range(7):
    a=i*2*pi/7
    cyl((x+.195*math.sin(a),y*1.284,.53+.195*math.cos(a)),.026,.034,white,pi/2)
 render('truck')
def drone(n,color):
 start((0,0,-.12),(4.8,-11,3.9),5.98)
 for i in (-1,1):
  for j in (-1,1):
   pt=(i*1.45,j*1.34,.14)
   beam((i*.47,j*.16,-.04),pt,.158,dark)
   beam((i*.42,j*.18,.02),(i*1.17,j*1.055,.18),.152,white)
   cyl(pt,.21,.26,silver)
   cyl((pt[0],pt[1],.245),.212,.095,color)
   cyl((pt[0],pt[1],.344),.16,.18,dark)
   cyl((pt[0],pt[1],.459),.071,.12,white)
   a=i*j*.49+.24
   box((pt[0],pt[1],.43),(1.85,.118,.043),silver,.02,a)
   for k in [-1,1]:
    box((pt[0]+k*.83*math.cos(a),pt[1]+k*.83*math.sin(a),.432),(.17,.12,.047),white,.014,a)
   beam((i*.48,j*.46,-.08),(i*.59,j*.7,-.84),.069,silver)
  box((0,i*.7,-.84),(1.72,.115,.104),dark,.04)
  for k in [-1,1]:box((k*.79,i*.7,-.84),(.15,.117,.11),white)
 box((0,0,-.122),(1.57,1.11,.42),dark,.18)
 box((0,0,.068),(1.8,1.18,.44),white,.2)
 box((-.13,0,.29),(1.15,.87,.125),silver,.058)
 box((-.13,0,.35),(.91,.7,.057),white,.027)
 box((0,-.592,.042),(1.32,.026,.102),color,.012)
 for k in [-1,1]:
  box((.89,k*.25,.07),(.065,.21,.082),dark)
  box((.92,k*.25,.07),(.05,.11,.061),color)
 if n==1:
  box((.39,0,-.47),(.61,.55,.44),silver,.105)
  cyl((.39,-.295,-.46),.215,.123,dark,pi/2)
  cyl((.39,-.376,-.46),.146,.068,glass,pi/2)
  cyl((.39,-.418,-.46),.066,.025,blue,pi/2)
 else:
  box((0,0,-.51),(1.0,.84,.53),color,.052)
  box((0,0,-.42),(1.034,.87,.059),dark)
  box((0,0,-.53),(.112,.868,.54),white)
 render('u'+str(n))
truck()
for i,m in enumerate([amber,aqua,blue],1):drone(i,m)

