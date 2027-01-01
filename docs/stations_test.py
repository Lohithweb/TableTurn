from playwright.sync_api import sync_playwright
from time import monotonic
import os
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get("CHROME_PATH","/tmp/chromium"),args=['--no-sandbox','--disable-dev-shm-usage'])
 url='http://127.0.0.1:3010'
 c=b.new_context(viewport={'width':1200,'height':780}); c.set_default_timeout(6000)
 api=pw.request.new_context(base_url=url)
 frames={'A':[],'B':[]}
 def station(s):
  p=c.new_page()
  p.on("websocket",lambda ws: ws.on("framereceived",lambda frame: frames[s].append(str(frame))))
  p.goto(url+'/?station='+s)
  p.wait_for_selector('[data-live=true]')
  return p
 a,d=station('A'),station('B')
 def create(ids,kitchen="HSR"):
  r=api.post('/api/orders',data=dict(kitchenId=kitchen,source="COUNTER",items=[dict(dishId='dish-00'+str(i),quantity=1) for i in ids]))
  assert r.status==201,r.text()
  return r.json()['orderId']
 def card(p,id):return p.locator('[data-ticket="'+id+'"]')
 def live(p,id,start):
  card(p,id).wait_for(state='visible',timeout=2000)
  ms=round((monotonic()-start)*1000)
  assert ms<=2000,ms
  print('PASS',id,'visible in',ms,'ms',flush=True)
 t=monotonic();x=create([1]);live(a,x,t)
 t=monotonic();y=create([2]);live(d,y,t)
 t=monotonic();z=create([1,2]);live(a,z,t);live(d,z,t)
 w=create([1],"WHITEFIELD");a.wait_for_timeout(2100)
 assert not card(a,y).count() and not card(d,x).count()
 assert 'Paneer' not in card(a,z).inner_text() and 'Butter' not in card(d,z).inner_text()
 for s,wrong in [('A',y),('B',x)]:
  events=' '.join(m for m in frames[s] if 'new-ticket' in m)
  assert z in events and wrong not in events and w not in events
  assert ('dish-002' if s=='A' else 'dish-001') not in events
 print('PASS no unrelated items in new-ticket frames or on boards')
 form=c.new_page();form.goto(url)
 form.get_by_role('button',name='Add Paneer makhani rice bowl',exact=True).first.click()
 with form.expect_response(lambda r:r.url.endswith('/api/orders') and r.status==201) as response:
  t=monotonic()
  form.get_by_role('button',name='Create order',exact=True).first.click()
 real=response.value.json()['orderId']
 live(d,real,t)
 assert not card(a,real).count()
 print('PASS browser order form',real)
 for page in [a,d]:
  page.set_viewport_size({'width':390,'height':844})
  assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
  assert page.locator('.slips article').first.evaluate('el=>el.scrollWidth<=el.clientWidth')
  page.set_viewport_size({'width':1200,'height':780})
 a.screenshot(path='station-A.png');d.screenshot(path='station-B.png')
 c.set_offline(True)
 a.wait_for_selector('[data-live=false]')
 r=create([1])
 assert api.patch('/api/orders/'+x+'/status',data={'status':'CANCELLED'}).ok
 assert not card(a,r).count()
 c.set_offline(False)
 card(a,r).wait_for(timeout=12000);card(a,x).wait_for(state='detached',timeout=12000)
 assert card(a,r).count()==1
 print('PASS final state after offline interval')
 b.close()
