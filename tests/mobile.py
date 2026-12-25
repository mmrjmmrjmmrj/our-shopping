from playwright.sync_api import sync_playwright
import time,threading,http.server,os
class Quiet(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*a): pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),Quiet)
threading.Thread(target=server.serve_forever,daemon=True).start()
state=dict(products=[],needs=[],cart=[],history=[],ready=False,revision=0)
def mock(route):
 r=route.request
 headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*'}
 if r.method=='OPTIONS':return route.fulfill(status=204,headers=headers)
 if '/auth/' in r.url:return route.fulfill(headers=headers,json=dict(access_token='local-test',refresh_token='test',expires_in=3600,user=dict(id='test')))
 if 'shop_write' in r.url:
  payload=r.post_data_json
  assert payload['ver']==state['revision']
  state['revision']+=1
  for key,values in payload['changes'].items():
   if key in ['ready','budget','route']:state[key]=values
   elif key=='purchase':state['history'].append(values)
   else:
    for v in values:
     state[key]=[x for x in state[key] if x['id']!=v['id']]
     if not v.get('remove') and not v.get('resolved'):state[key].append(dict(prices=[],**{k:w for k,w in v.items() if k!='prices'}))
  return route.fulfill(status=204,headers=headers)
 route.fulfill(json=state,headers=headers)
with sync_playwright() as w:
 b=w.chromium.launch(executable_path='/usr/bin/chromium')
 errors=[]
 def phone(width):
  p=b.new_page(viewport=dict(width=width,height=880))
  p.set_default_timeout(4000)
  p.on('pageerror',lambda e:(print(e),errors.append(e)))
  p.on('console',lambda m:print(m.text[:200]) if m.type=='error' else None)
  p.route('https://*.supabase.co/**',mock)
  p.goto('http://127.0.0.1:%d/'%server.server_port)
  p.check('#remember');p.fill('[name=email]','local@example.invalid')
  p.fill('[name=password]','local-test')
  p.click('form .primary')
  p.wait_for_selector('.tile')
  assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
  p.evaluate('navigator.serviceWorker.ready.then(()=>true)')
  return p
 p=phone(412)
 q=phone(340)
 p.screenshot(path='/tmp/home.png')
 def click(a):p.click('[data-do="'+a+'"]')
 def fill(k,v):p.fill('dialog [name='+k+']',v)
 def save():
  p.click('footer .primary')
  p.wait_for_selector('dialog',state='hidden')
 click('1')
 p.fill('input[type=search]','חלב')
 click('newSearch')
 assert p.input_value('dialog [name=name]')=='חלב'
 fill('price','6.5');save()
 p.click('[data-do^="remove:"]')
 p.wait_for_selector('article',state='hidden')
 p.fill('input[type=search]','חלב')
 assert not p.locator('[data-do=newSearch]').count()
 p.click('#catalog [data-do^="add:"]')
 p.wait_for_selector('[data-do^="remove:"]')
 assert len(state['products'])==1 and len(state['cart'])==1
 p.click('[data-do^="remove:"]')
 p.wait_for_selector('article',state='hidden')
 click('4')
 p.wait_for_selector('article')
 click('2');click('need');fill('name','חלב');save()
 p.wait_for_selector('article')
 click('1');p.click('[data-do^="include"]');click('ready')
 p.wait_for_selector('.mark')
 click('budget');fill('budget','5');save()
 p.wait_for_selector('.live.over')
 p.emulate_media(media='print')
 assert p.is_visible('#paper') and not p.is_visible('nav') and p.locator('#paper td b').count()==1
 assert '6.50' in p.inner_text('#paper')
 p.pdf(path='/tmp/shopping-print.pdf',format='A4')
 p.emulate_media(media='screen')
 p.click('[data-do^="toggle"]');p.wait_for_selector('[data-do=finish]')
 assert p.locator('#taken .mark[aria-checked=true]').count()==1 and not p.locator('.mark[aria-checked=false]').count()
 p.click('[data-do^="toggle"]');p.wait_for_selector('[data-do=finish]',state='hidden')
 p.click('[data-do^="shelf:"]');fill('unit_price','7');save()
 click('finish');fill('withdrawn','50');fill('cash_paid','7');fill('store','בדיקה');save()
 assert state['history'][0]['cash_paid']==7 and state['history'][0]['estimate']==6.5
 click('6');p.get_by_text('מזומן החודש').click();p.get_by_text('השוואת מחירים בין חנויות').click()
 assert '43.00' in p.inner_text('main')
 q.wait_for_selector('text=1 קניות',timeout=11000)
 assert len(state['history'])==1 and not state['cart'] and not state['needs']
 click('4');p.click('[data-do^="add:"]')
 p.wait_for_selector('[data-do^="add:"]:has-text("1")')
 click('1')
 assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
 p.click('article .trash svg')
 p.wait_for_selector('article',state='hidden')
 assert not state['cart'] and len(state['products'])==1 and not p.locator('dialog').is_visible()
 click('undo');p.wait_for_selector('article');p.click('article .trash');p.wait_for_selector('article',state='hidden')
 click('route');save()
 click('4')
 p.on('dialog',lambda d:d.accept())
 p.click('[data-do^="archive"]');p.wait_for_selector('article',state='hidden')
 click('1')
 p.evaluate('''void (window.SpeechRecognition=class {start(){this.onresult({resultIndex:0,results:[Object.assign([{transcript:"שני תפוחים, לחם"}],{isFinal:true})]});this.onend()}})''')
 click('voice')
 assert p.input_value('#quick')=='2 תפוחים\nלחם'
 p.evaluate("""void (window.SpeechRecognition=class {start(){this.onerror({error:"network"});this.onend()}})""")
 click('voice')
 assert 'שירות זיהוי' in p.inner_text('#voiceStatus')
 click('keyboard')
 assert p.input_value('#quick')=='2 תפוחים\nלחם'
 p.fill('#quick','שני תפוחים ולחם')
 click('splitSpeech')
 assert p.input_value('#quick')=='2 תפוחים\nלחם'
 p.fill('#quick','2 תפוחים, לחם\nתפוחים')
 click('batch')
 p.wait_for_selector('[data-do^="remove:"]')
 assert len(state['cart'])==2 and state['cart'][0]['quantity']==3
 click('2')
 p.fill('#quick','תפו, גבינה')
 p.click('[data-do^="pick:"]')
 assert 'תפוחים' in p.input_value('#quick')
 click('both')
 p.wait_for_selector('[data-do^="remove:"]')
 p.get_by_text('גבינה',exact=False).first.wait_for()
 assert len(state['needs'])==2 and len(state['cart'])==3
 assert len([x for x in state['products'] if not x.get('archived')])==3
 click('2')
 p.fill('#quick','ביצים')
 click('batch')
 p.wait_for_selector('[data-do^="include:"]')
 assert len(state['needs'])==3 and len(state['cart'])==3
 click('0');click('5')
 p.set_input_files('[name=photos]','icon192.png')
 p.get_by_text('בדקו את הטקסט שזוהה').wait_for(timeout=20000)
 click('1')
 p.context.set_offline(True)
 p.fill('#quick','מוצר ללא רשת')
 click('batch')
 p.get_by_text('ממתינים לסנכרון',exact=False).wait_for()
 p.reload();p.wait_for_selector('aside')
 click('1');p.get_by_text('מוצר ללא רשת',exact=False).first.wait_for()
 p.context.set_offline(False);p.wait_for_selector('aside',state='hidden')
 assert any(r['name']=='מוצר ללא רשת' for r in state['cart'])
 p.reload();p.wait_for_selector('.tile')
 assert p.evaluate("!!localStorage.getItem('our-family')")
 assert not errors
 print('PASS')
