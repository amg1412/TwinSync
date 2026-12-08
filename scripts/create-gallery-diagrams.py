"""Create editable SVG gallery diagrams and 3:2 PNG exports."""
from pathlib import Path
from html import escape
import zipfile
import re
from PIL import Image, ImageDraw, ImageFont

OUT = Path(__file__).resolve().parents[1] / 'output/project-media/diagrams'
INK, MUTED, BLUE, LINE = '#172B4D', '#5E6C84', '#0052CC', '#DCE3EC'

class Canvas:
    def __init__(self, number, section, title, subtitle):
        self.raster = Image.new('RGB', (1800, 1200), 'white')
        self.draw = ImageDraw.Draw(self.raster)
        self.draw.rounded_rectangle((80,70,88,100),radius=2,fill=BLUE)
        self.parts = [f'''<svg xmlns="http://www.w3.org/2000/svg" width="1800" height="1200" viewBox="0 0 1800 1200">
        <defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="#7A8BA5"/></marker></defs>
        <rect width="1800" height="1200" fill="#FFFFFF"/>
        <rect x="80" y="70" width="8" height="30" rx="2" fill="{BLUE}"/>
        ''']
        self.text(108, 94, 'TwinSync', 29, bold=True)
        self.text(1720, 94, section.upper(), 19, color=MUTED, anchor='end', spacing=2)
        self.text(80, 190, title, 57, bold=True)
        self.text(80, 244, subtitle, 25, color=MUTED)
        self.line(80, 292, 1720, 292, color=LINE, width=2)
        self.line(80, 1100, 1720, 1100, color=LINE, width=2)
        self.text(80, 1148, 'ATLASSIAN FORGE', 17, color=MUTED)
        self.text(1720, 1148, f'TwinSync  /  {number:02}', 19, color=MUTED, anchor='end')
    def text(self, x, y, value, size=25, color=INK, bold=False, anchor='start', spacing=0, mono=False):
        family = 'DejaVu Sans Mono' if mono else 'Arial'
        self.parts.append(f'<text x="{x}" y="{y}" font-family="{family}" font-size="{size}" font-weight="{700 if bold else 400}" fill="{color}" text-anchor="{anchor}" letter-spacing="{spacing}">{escape(value)}</text>')
        path = '/usr/share/fonts/truetype/msttcorefonts/Arial_Bold.ttf' if bold else '/usr/share/fonts/truetype/msttcorefonts/Arial.ttf'
        font = ImageFont.truetype(path, size)
        self.draw.text((x,y),value,font=font,fill=color,anchor={'start':'ls','end':'rs','middle':'ms'}[anchor])
    def lines(self, x, y, lines, size=24, color=MUTED, gap=35):
        for i, value in enumerate(lines): self.text(x, y+i*gap, value, size, color)
    def rect(self, x, y, w, h, fill='#F7F9FC', stroke=LINE, radius=12):
        self.parts.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{radius}" fill="{fill}" stroke="{stroke}" stroke-width="2"/>')
        self.draw.rounded_rectangle((x,y,x+w,y+h),radius=radius,fill=fill,outline=stroke,width=2)
    def connector(self, points, color, width, arrow):
        self.draw.line(points,fill=color,width=width,joint='curve')
        if arrow:
            (x0,y0),(x,y)=points[-2:]
            dx,dy=x-x0,y-y0
            length=(dx*dx+dy*dy)**0.5
            ux,uy=dx/length,dy/length
            self.draw.polygon([(x,y),(x-14*ux+6*uy,y-14*uy-6*ux),(x-14*ux-6*uy,y-14*uy+6*ux)],fill=color)
    def line(self, x1, y1, x2, y2, color='#7A8BA5', width=3, arrow=False):
        self.parts.append(f'<path d="M{x1} {y1} L{x2} {y2}" fill="none" stroke="{color}" stroke-width="{width}" {"marker-end="+chr(34)+"url(#arrow)"+chr(34) if arrow else ""}/>')
        self.connector([(x1,y1),(x2,y2)],color,width,arrow)
    def path(self, d, arrow=True):
        self.parts.append(f'<path d="{d}" fill="none" stroke="#7A8BA5" stroke-width="3" stroke-linejoin="round" {"marker-end="+chr(34)+"url(#arrow)"+chr(34) if arrow else ""}/>')
        tokens=re.findall(r'[MLHV]|-?\d+',d); points=[]; i=0; x=y=0
        while i<len(tokens):
            command=tokens[i]; i+=1
            if command in ('M','L'): x,y=int(tokens[i]),int(tokens[i+1]); i+=2
            elif command=='H': x=int(tokens[i]); i+=1
            elif command=='V': y=int(tokens[i]); i+=1
            points.append((x,y))
        self.connector(points,'#7A8BA5',3,arrow)
    def label(self, x, y, value): self.text(x, y, value, 18, color=MUTED, bold=True, spacing=1.5)
    def card(self, x, y, w, h, title, body, accent=False):
        self.rect(x,y,w,h,fill='#F0F5FF' if accent else '#F7F9FC',stroke='#B8CDF2' if accent else LINE)
        self.text(x+26,y+45,title,28,bold=True)
        self.lines(x+26,y+83,body,22,gap=31)
    def save(self, name):
        svg = OUT / f'{name}.svg'
        svg.write_text(''.join(self.parts)+'</svg>')
        self.raster.save(OUT/f'{name}.png',optimize=True)

def architecture():
    c=Canvas(1,'System architecture','Hardware evidence. Engineering context.','A native Forge application connecting device telemetry with Jira and Confluence.')
    c.label(80,340,'INPUTS & INTERFACE'); c.label(600,340,'FORGE APPLICATION'); c.label(1270,340,'ATLASSIAN WORKSPACE')
    c.card(80,380,370,145,'Device / edge gateway',['JSON telemetry snapshot','Authenticated POST endpoint'])
    c.card(600,380,510,145,'Telemetry ingestion',['Validate payload and issue access','Associate snapshot with a Jira issue'],True)
    c.card(1270,380,450,145,'Jira + JSM',['Incident or work item','Saved diagnosis and issue comment'])
    c.line(450,452,598,452,arrow=True)
    c.line(1110,452,1268,452,arrow=True)
    c.card(80,600,370,330,'Diagnostics frontend',['Native UI Kit','Issue panel + standalone page','','Load sample field faults','Inspect readings and logs','Launch Rovo triage'])
    c.card(600,600,510,145,'Forge KVS',['Telemetry and batch metadata','Evaluations and diagnosis revisions'])
    c.line(855,525,855,598,arrow=True)
    c.card(1270,600,450,145,'Confluence knowledge',['Compatibility matrix and advisories','Calibration SOPs and post-mortems'])
    c.card(600,820,510,145,'Rules + Rovo actions',['Evaluate documented compatibility','Explain, cite evidence and save'],True)
    c.path('M450 765 H520 V892 H598')
    c.line(855,745,855,818,arrow=True)
    c.path('M1270 675 H1190 V865 H1112')
    c.path('M1110 925 H1230 V500 H1268')
    c.lines(80,1020,['Teamwork Graph: the frontend also explores links between Confluence engineering pages.'],23)
    c.save('01-system-architecture')

def workflow():
    c=Canvas(2,'Triage workflow','From a field fault to a cited diagnosis.','Explicit compatibility rules establish the verdict. Rovo explains the supporting evidence.')
    stages=[('01','Capture','Device identity, firmware,','sensor readings and logs.'),('02','Find evidence','Search Confluence for','matching hardware context.'),('03','Evaluate','Match explicit rules and','prioritize recall advisories.'),('04','Explain & save','Rovo cites its evidence;','results return to the issue.')]
    for i,(n,title,a,b) in enumerate(stages):
        x=80+i*420
        c.rect(x,380,370,290)
        c.rect(x+26,408,56,46,fill='#E9F0FC',stroke='#E9F0FC',radius=8)
        c.text(x+54,439,n,23,color=BLUE,bold=True,anchor='middle')
        c.text(x+26,510,title,30,bold=True)
        c.lines(x+26,560,[a,b],23,gap=34)
        if i<3: c.line(x+370,525,x+416,525,arrow=True)
    c.label(80,750,'DECISION PRINCIPLES')
    c.card(80,790,510,190,'Evidence before classification',['No matching rule → UNKNOWN.','Missing evidence is not compatibility.'])
    c.card(645,790,510,190,'Recall takes precedence',['A qualified firmware pairing does not','override an applicable batch advisory.'])
    c.card(1210,790,510,190,'Results stay traceable',['Citations and snapshot revision are saved.','JSM comments use internal notes.'])
    c.text(80,1044,'AI reasoning runs in Atlassian Rovo. No external LLM API is used.',24,color=MUTED)
    c.save('02-triage-workflow')

def scenarios():
    c=Canvas(3,'Demo scenarios','Three faults. Distinct engineering outcomes.','Built-in synthetic telemetry demonstrates batch, firmware and calibration diagnosis.')
    cols=[
      ('A','Batch defect','#B42318','#FFF3F1','REV-C2  /  BATCH-2026-Q3-04','IMU gyro drift',['Temperature: 68.4°C','Gyro bias Z: 0.084'],['KNOWN_BATCH_DEFECT'],['BATCH_RECALL_ADVISORY'],['Batch advisory','Quarantine and supplier RMA']),
      ('B','Firmware regression','#975A00','#FFF8EB','REV-D1  /  v2.4.1-rc3','CAN bus timeout',['Packet drop: 18.7%','CAN latency: 124 ms'],['FIRMWARE_REGRESSION'],['INCOMPATIBLE_FIRMWARE'],['Compatibility matrix','Documented rollback procedure']),
      ('C','Calibration drift','#006B73','#ECF8F8','REV-D1  /  v2.3.8','Force-torque offset',['Force offset: 8.4 N','Torque offset: 0.61 Nm'],['CALIBRATION_DRIFT'],['COMPATIBLE'],['Calibration SOP','Approved recalibration procedure']),
    ]
    for i,(n,title,color,tint,device,fault,metrics,category,verdict,evidence) in enumerate(cols):
        x=80+i*565
        c.rect(x,360,510,660,fill='#FFFFFF')
        c.rect(x+1,361,508,125,fill=tint,stroke=tint,radius=11)
        c.text(x+26,405,'PRESET '+n,18,color=color,bold=True,spacing=1.5)
        c.text(x+26,454,title,32,bold=True)
        c.text(x+26,535,device,20,color=MUTED)
        c.text(x+26,580,fault,28,bold=True)
        c.lines(x+26,625,metrics,24,gap=34)
        c.line(x+26,692,x+484,692,color=LINE,width=2)
        c.label(x+26,730,'DIAGNOSIS')
        c.text(x+26,767,category[0],22,color=color,bold=True)
        c.label(x+26,815,'COMPATIBILITY')
        c.text(x+26,852,verdict[0],22,color=color,bold=True)
        c.label(x+26,908,'EVIDENCE → NEXT STEP')
        c.lines(x+26,946,evidence,22,gap=32)
    c.text(80,1062,'Compatible firmware does not mean the device is fault-free. Demo documentation is synthetic.',23,color=MUTED)
    c.save('03-demo-scenarios')

if __name__=='__main__':
    OUT.mkdir(parents=True,exist_ok=True)
    architecture(); workflow(); scenarios()
    from PIL import Image
    for png in sorted(OUT.glob('*.png')):
        with Image.open(png) as image:
            assert image.size==(1800,1200)
        assert png.stat().st_size < 5_000_000
        print(f'{png.name}: 1800 × 1200, {png.stat().st_size/1_000_000:.2f} MB')
    with zipfile.ZipFile(OUT/'twinsync-professional-diagrams.zip','w',zipfile.ZIP_DEFLATED) as archive:
        for item in sorted(OUT.glob('*')):
            if item.suffix in ['.svg','.png']: archive.write(item,item.name)
