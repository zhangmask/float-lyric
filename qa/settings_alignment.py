"""Measure the actual settings control geometry in the production frontend."""
import argparse, functools, json, pathlib, threading
from urllib.parse import urlsplit
from http.server import ThreadingHTTPServer
from playwright.sync_api import sync_playwright, expect
from folio_smoke import ROOT, Handler, fixture

CATS=['播放','歌词','悬浮窗','显示与动效','服务连接','数据与隐私','关于']
MEASURE="""()=>{
 const p=document.querySelector('.settings-hub .pref-content'), rect=e=>{let b=e.getBoundingClientRect();return [b.x,b.y,b.width,b.height].map(v=>Math.round(v*100)/100)};
 const rows=[...p.querySelectorAll('.row,.field,.hub-link-row')].filter(e=>e.getClientRects().length);
 const rowData=rows.map(e=>{
  let label=e.querySelector('.row-label,.field-label,.hub-link-row>span');
  let control=e.querySelector(':scope>.seg,:scope>.range-ctl,:scope>.switch,:scope>.hub-action,:scope>.btn,:scope>.field-ctl,:scope>kbd,:scope>.hub-inline-control,:scope>.hub-value,:scope>svg');
  return {label:label?.textContent.trim()||'(action)',row:rect(e),labelRect:label&&rect(label),controlRect:control&&rect(control),kind:control?.className||control?.tagName||'',buttons:[...e.querySelectorAll('button')].filter(b=>b.getClientRects().length).map(b=>({text:b.innerText||b.getAttribute('aria-label'),box:rect(b),icon:b.querySelector('svg')&&rect(b.querySelector('svg'))})),segments:[...e.querySelectorAll('.seg button')].map(rect),slider:e.querySelector('input[type=range]')&&rect(e.querySelector('input[type=range]')),rangeValue:e.querySelector('.pct')&&rect(e.querySelector('.pct'))};
 });
 const nav=[...document.querySelectorAll('.pref-nav button')].filter(b=>b.getClientRects().length).map(b=>({name:b.textContent.trim(),box:rect(b),icon:rect(b.querySelector('svg')),label:rect(b.querySelector('span'))}));
 return {rows:rowData,nav,overflow:p.scrollWidth-p.clientWidth,content:rect(p)};
}"""
def main():
 ap=argparse.ArgumentParser();ap.add_argument('out',type=pathlib.Path);ap.add_argument('--chromium',required=True);ap.add_argument('--assert-aligned',action='store_true');a=ap.parse_args();a.out.mkdir(parents=True,exist_ok=True)
 server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(ROOT/'dist')));threading.Thread(target=server.serve_forever,daemon=True).start();origin=f'http://127.0.0.1:{server.server_port}'
 result={};fail=[];errors=[];external=[]
 with sync_playwright() as p:
  browser=p.chromium.launch(executable_path=a.chromium,headless=True,args=['--mute-audio'])
  for w,h,rtl,touch in [(1080,720,False,False),(720,500,False,False),(360,400,False,False),(360,400,True,True)]:
   ctx=browser.new_context(viewport=dict(width=w,height=h),locale='zh-CN',reduced_motion='reduce',has_touch=touch)
   ctx.add_init_script("localStorage.setItem('floatlyric-mock-v2',"+json.dumps(json.dumps(fixture('normal')))+");")
   ctx.route('**/*',lambda r:r.continue_() if urlsplit(r.request.url).netloc==urlsplit(origin).netloc or r.request.url.startswith(('data:','blob:')) else (external.append(r.request.url),r.abort()))
   pg=ctx.new_page();pg.on('pageerror',lambda e:errors.append(str(e)));pg.goto(origin)
   if rtl:pg.evaluate("document.documentElement.dir='rtl'")
   pg.get_by_role('button',name='设置',exact=True).click();dlg=pg.get_by_role('dialog',name='设置')
   key=f'{w}x{h}'+('-rtl-touch' if rtl else '');result[key]={}
   def collect(name,screenshot=None):
    d=pg.evaluate(MEASURE);result[key][name]=d
    if screenshot:pg.mouse.move(0,0);pg.screenshot(path=str(a.out/f'{key}-{screenshot}.png'))
   def open_page(name):
    back=dlg.get_by_role('button',name='返回设置分类')
    if back.is_visible():back.click()
    dlg.get_by_role('button',name=name,exact=True).click()
    expect(dlg.get_by_role('heading',name=name,exact=True)).to_be_visible()
   if w<=620:collect('index','index')
   for i,name in enumerate(CATS):
    open_page(name);collect(name,str(i))
    if name=='服务连接':
     for service in ['asr','translate']:
      dlg.locator(f'[data-service={service}]').click()
      collect(service,service)
      dlg.locator('.advanced summary').click();collect(service+'-advanced',service+'-advanced')
      dlg.get_by_role('button',name='服务连接',exact=True).first.click()
   dlg.get_by_role('button',name='关闭设置').click()
   expect(pg.get_by_role('button',name='设置',exact=True)).to_be_focused();ctx.close()
  browser.close()
 server.shutdown()
 for window,pages in result.items():
  rtl='rtl' in window
  for page,data in pages.items():
   if data['overflow']>1:fail.append((window,page,'overflow',data['overflow']))
   rail=[r['controlRect'] for r in data['rows'] if r['controlRect'] and (r['kind']=='seg' or 'range-ctl' in str(r['kind']))]
   if rail:
    if max(b[2] for b in rail)-min(b[2] for b in rail)>1:fail.append((window,page,'rail width drift'))
    if max(b[3] for b in rail)-min(b[3] for b in rail)>1:fail.append((window,page,'rail height drift'))
   actions=[r['controlRect'] for r in data['rows'] if r['controlRect'] and str(r['kind']).startswith('btn')]
   if actions and (max(b[2] for b in actions)-min(b[2] for b in actions)>1 or max(b[3] for b in actions)-min(b[3] for b in actions)>1):fail.append((window,page,'action size drift'))
   for r in data['rows']:
    row,label,control=r['row'],r['labelRect'],r['controlRect']
    if not row or not control:continue
    if r['label']=='(action)' and 'field-ctl' in str(r['kind']):
     for b in r['buttons']:
      if '测试' in b['text']:
       b=b['box']
       if abs((b[0] if rtl else b[0]+b[2])-(control[0] if rtl else control[0]+control[2]))>1:fail.append((window,page,'test button edge drift'))
    if r['slider'] and r['rangeValue']:
     if abs(r['slider'][1]+r['slider'][3]/2-r['rangeValue'][1]-r['rangeValue'][3]/2)>1:fail.append((window,page,r['label'],'slider value center drift'))
    if r['segments']:
     widths=[b[2] for b in r['segments']];heights=[b[3] for b in r['segments']]
     if max(widths)-min(widths)>1:fail.append((window,page,r['label'],'segment width drift',round(max(widths)-min(widths),2)))
     if max(heights)-min(heights)>1:fail.append((window,page,r['label'],'segment height drift',max(heights)-min(heights)))
    if not label or r['label']=='(action)' or 'field-ctl' in str(r['kind']) or r['kind']=='svg':continue
    mid=lambda b:b[1]+b[3]/2
    if abs(mid(label)-mid(control))>1 and label[3]<30:fail.append((window,page,r['label'],'vertical drift',round(mid(label)-mid(control),2)))
    row_edge=row[0] if rtl else row[0]+row[2]
    ctrl_edge=control[0] if rtl else control[0]+control[2]
    if abs(ctrl_edge-row_edge)>1:fail.append((window,page,r['label'],'trailing drift',round(ctrl_edge-row_edge,2)))
   nav=data['nav']
   if nav:
    icon_centers=[n['icon'][0]+n['icon'][2]/2 for n in nav]
    if max(icon_centers)-min(icon_centers)>1:fail.append((window,page,'nav icon drift',max(icon_centers)-min(icon_centers)))
    for item in nav:
     if abs(item['box'][1]+item['box'][3]/2-item['icon'][1]-item['icon'][3]/2)>1:fail.append((window,page,'nav vertical icon drift',item['name']))
 (a.out/'geometry.json').write_text(json.dumps(result,ensure_ascii=False,indent=2))
 (a.out/'deviations.json').write_text(json.dumps(fail,ensure_ascii=False,indent=2))
 print(json.dumps(fail,ensure_ascii=False,indent=2))
 assert not external and not errors,(external,errors)
 if a.assert_aligned:assert not fail,fail
if __name__=='__main__':main()
