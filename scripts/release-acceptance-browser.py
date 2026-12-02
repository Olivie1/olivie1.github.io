"""Isolated browser acceptance; no production database or external services."""
import base64, json, os, signal, subprocess, tempfile, time, urllib.request
from pathlib import Path
import websocket
ROOT = Path(__file__).resolve().parents[2]
processes = []
work = tempfile.TemporaryDirectory(prefix='ibuki-name-entry-')
logs = open(Path(work.name) / 'services.log', 'w+')

def launch(args, cwd, env=None):
    p = subprocess.Popen(args, cwd=cwd, env=env, stdout=logs, stderr=logs, start_new_session=True)
    processes.append(p)
    return p

def request(url):
    with urllib.request.urlopen(url, timeout=2) as r:
        return r.read()

def ready(url):
    for _ in range(120):
        try: return request(url)
        except Exception: time.sleep(.15)
    raise RuntimeError(f'Not ready: {url}')

try:
    import socket
    for port in (8019,5189,9239):
        with socket.socket() as probe:
            probe.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            probe.bind(('127.0.0.1',port))  # Refuse to reuse somebody else's service.
    env = {**os.environ, 'DB_PATH': str(Path(work.name)/'test.db'), 'ENV':'development',
           'TRAINER_SECRET':'local-browser-acceptance-only', 'JWT_SECRET':'local-browser-acceptance-jwt-key-only',
           'OPENAI_API_KEY':'', 'TELEGRAM_BOT_TOKEN':'', 'FRONTEND_URL':'http://127.0.0.1:5189', 'CORS_ORIGINS':'http://127.0.0.1:5189'}
    seed_meta = Path(work.name)/'metadata.json'
    subprocess.run([str(ROOT/'ibuki-back/venv/bin/python'), str(ROOT/'ibuki-back/scripts/seed_release_acceptance.py'), '--db', env['DB_PATH'], '--metadata', str(seed_meta)], cwd=ROOT/'ibuki-back', env=env, check=True, stdout=logs, stderr=logs)
    meta=json.loads(seed_meta.read_text())
    # Provision real individual logins without exposing passwords in artifacts.
    provision = '''from app.core.database import SessionLocal
from app.models import TrainerAccount
from app.core.passwords import hash_password
with SessionLocal.begin() as db:
    db.add(TrainerAccount(id='trainer-main',username='acceptance.coach',password_hash=hash_password('local-browser-acceptance-only')))
    db.add(TrainerAccount(id='trainer-other',username='other.coach',password_hash=hash_password('other-browser-acceptance-only')))
'''
    subprocess.run([str(ROOT/'ibuki-back/venv/bin/python'), '-c', provision], cwd=ROOT/'ibuki-back', env=env, check=True, stdout=logs, stderr=logs)
    env['ALLOW_LEGACY_TRAINER_LOGIN']='false'
    artifacts=ROOT/'artifacts/release-acceptance-2026-10-28'
    artifacts.mkdir(parents=True,exist_ok=True)
    (artifacts/'browser-result.json').write_text(json.dumps({'browser_checks':'RUNNING','human_30_second_acceptance':'NOT_RUN'}))
    launch([str(ROOT/'ibuki-back/venv/bin/python'), '-m','uvicorn','main:app','--host','127.0.0.1','--port','8019'], ROOT/'ibuki-back', env)
    ready('http://127.0.0.1:8019/health')
    launch(['node','node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','5189','--strictPort'], ROOT/'olivie1.github.io',
           {**os.environ, 'VITE_API_URL':'http://127.0.0.1:8019', 'BROWSER':'none'})
    ready('http://127.0.0.1:5189')
    launch([os.environ.get('CHROMIUM_BIN','/snap/chromium/current/usr/lib/chromium-browser/chrome'),'--headless','--no-sandbox','--disable-dev-shm-usage',
            '--remote-debugging-port=9239','--remote-allow-origins=*',f'--user-data-dir={work.name}/chrome','about:blank'], ROOT)
    targets = json.loads(ready('http://127.0.0.1:9239/json'))
    ws = websocket.create_connection(next(t['webSocketDebuggerUrl'] for t in targets if t['type']=='page'), timeout=15)
    counter=0
    events=[]
    def cdp(method, params=None):
        global counter
        counter+=1
        ws.send(json.dumps({'id':counter,'method':method,'params':params or {}}))
        while True:
            result=json.loads(ws.recv())
            if result.get('id')==counter:
                if 'error' in result: raise RuntimeError(result['error'])
                return result.get('result',{})
            if 'method' in result: events.append(result)
    def js(expr):
        result=cdp('Runtime.evaluate',{'expression':expr,'returnByValue':True,'awaitPromise':True})
        if 'exceptionDetails' in result: raise RuntimeError(result['exceptionDetails'])
        return result.get('result',{}).get('value')
    def wait(expr):
        for _ in range(100):
            if js(expr): return
            time.sleep(.1)
        raise AssertionError(f'{expr}\n{js("document.body.innerText")}')
    def goto(path):
        cdp('Page.navigate',{'url':'http://127.0.0.1:5189'+path})
        wait("document.readyState==='complete' && !!document.querySelector('#root')")
    def click(text):
        assert js(f"(() => {{const b=[...document.querySelectorAll('button,summary')].find(b=>b.textContent.trim()==={json.dumps(text)});if(!b||b.disabled)return false;b.click();return true;}})()"), text
    def field(selector,value):
        js(f"(() => {{const e=document.querySelector({json.dumps(selector)}); if(!e)throw Error('Missing field');const p=e.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(p,'value').set.call(e,{json.dumps(value)});e.dispatchEvent(new Event('input',{{bubbles:true}}));}})()")
    cdp('Emulation.setDeviceMetricsOverride',{'width':1440,'height':1100,'deviceScaleFactor':1,'mobile':False})
    goto('/coach-login')
    wait("!!document.querySelector('#secret')")
    field('#username','acceptance.coach');field('#secret','local-browser-acceptance-only');click('Вход')
    started=time.monotonic()
    wait("document.querySelectorAll('article.attention-card').length===12")
    ready_seconds=round(time.monotonic()-started,3)
    def text_of_cards():
        return js("[...document.querySelectorAll('article.attention-card')].map(c=>({name:c.querySelector('h3').textContent.trim(),color:[...c.classList].find(k=>/^attention-card-(red|yellow|gray|green)$/.test(k)).replace('attention-card-',''),text:c.innerText}))")
    cards=text_of_cards()
    assert [c['color'] for c in cards]==['red']*3+['yellow']*3+['gray']*5+['green'], cards
    expected_flags={'Алексей Иванов','Иван Петров','Мария Соколова','Анна Волкова','Дмитрий Смирнов','Ольга Морозова'}
    assert {c['name'] for c in cards[:6]}==expected_flags
    for label in ['Пришли: 9','С флагом: 6','Не заполнили: 5']:
        assert js(f"!!document.querySelector('[aria-label={json.dumps(label)}]')"),label
    assert js("document.body.innerText.includes('3 из 7 с высоким стрессом; 4 из 7 с болью')")
    assert js("document.body.innerText.includes('третий день подряд') && document.body.innerText.includes('обычно 1/5')")
    body=js('document.body.innerText')
    import re
    assert not re.search(r'\b[a-f0-9]{12,}\b|Pre\s*✓|Post\s*✓|AI-замет|Live-|device_token|attention_v1',body)
    assert not re.search(r'снизьте|увеличьте нагрузку|рекомендуется|рекомендуем|отдохните',body,re.I)
    for person in meta['people']:
        assert person['public_hash'] not in body and person['internal_id'] not in body
    # No need to open settings to see first-line causes on desktop.
    visible_flag_reasons=js("[...document.querySelectorAll('article.attention-card-red,article.attention-card-yellow')].every(c=>{const r=c.querySelector('p').getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight})")
    metrics=cdp('Page.getLayoutMetrics')['cssContentSize']
    screenshot=cdp('Page.captureScreenshot',{'format':'png','captureBeyondViewport':True,'clip':{'x':0,'y':0,'width':metrics['width'],'height':metrics['height'],'scale':1}})['data']
    (artifacts/'group-12-desktop.png').write_bytes(base64.b64decode(screenshot))
    initial_snapshot={'counts':{'arrived':9,'flagged':6,'missing_pre':5,'missing_post':8},'cards':cards,
        'automated_ready_seconds':ready_seconds,'all_six_flag_reasons_visible_desktop':visible_flag_reasons,
        'human_30_second_acceptance':'NOT_RUN'}
    (artifacts/'group-12-observed.json').write_text(json.dumps(initial_snapshot,ensure_ascii=False,indent=2))
    click('После тренировки')
    assert js("!!document.querySelector('[aria-label=\"Не заполнили: 8\"]')")
    pavel=next(c for c in text_of_cards() if c['name']=='Павел Орлов')
    assert pavel['color']=='gray' and 'Нет ответа после тренировки' in pavel['text']
    assert not any(c['color']=='green' and 'Нет ответа после тренировки' in c['text'] for c in text_of_cards())
    click('До тренировки')
    for width,height in [(320,650),(390,844)]:
        cdp('Emulation.setDeviceMetricsOverride',{'width':width,'height':height,'deviceScaleFactor':1,'mobile':True})
        assert js('document.documentElement.scrollWidth<=innerWidth+1')
        js('window.scrollTo(0,0)')
        name='group-12-mobile-'+str(width)+'.png'
        (artifacts/name).write_bytes(base64.b64decode(cdp('Page.captureScreenshot',{'format':'png'})['data']))
    # Open old snapshots without new fields, then old unversioned answers.
    goto('/dashboard?session_id='+meta['legacy_closed_id'])
    wait("document.body.innerText.includes('Итоги тренировки')")
    body=js('document.body.innerText')
    assert 'undefined' not in body and 'NaN' not in body and 'SYNTHETIC-LEGACY-PRIVATE-CODE' not in body
    goto('/dashboard?session_id='+meta['legacy_active_id'])
    wait("document.querySelectorAll('article.attention-card').length===1")
    assert js("document.body.innerText.toLocaleLowerCase().includes('место не указано')")
    assert js("document.body.innerText.includes('Имя не указано')")
    assert not js("document.body.innerText.includes('Нагрузка: 0') || document.body.innerText.includes('RPE: 0')")
    goto('/dashboard?session_id='+meta['session_id'])
    wait("document.querySelectorAll('article.attention-card').length===12")
    # A real network failure AFTER the server's 200 response and commit.
    cdp('Fetch.enable',{'patterns':[{'urlPattern':'*api/checkin/pre','requestStage':'Response'}]})
    elena=meta['people'][7]
    payload={'session_id':meta['session_id'],'device_token':elena['token'],'sleep':2,'fatigue':2,'stress':2,'pain':False,'pain_locations':[]}
    js("window.releaseLost=false;fetch('http://127.0.0.1:8019/api/checkin/pre',{method:'POST',headers:{'Content-Type':'application/json'},body:"+json.dumps(json.dumps(payload))+"}).then(()=>window.releaseLost='unexpected success').catch(()=>window.releaseLost=true);undefined")
    paused=None
    deadline=time.monotonic()+10
    while time.monotonic()<deadline:
        for event in events[:]:
            if event.get('method')=='Fetch.requestPaused':
                paused=event['params'];events.remove(event);break
        if paused:
            if paused['request']['method'] != 'POST':
                cdp('Fetch.continueRequest',{'requestId':paused['requestId']})
                paused=None
                continue
            break
        event=json.loads(ws.recv())
        events.append(event)
    assert paused and paused['responseStatusCode']==200,paused
    cdp('Fetch.failRequest',{'requestId':paused['requestId'],'errorReason':'ConnectionClosed'})
    wait('window.releaseLost===true')
    cdp('Fetch.disable')
    status=js("fetch('http://127.0.0.1:8019/api/checkin/pre',{method:'POST',headers:{'Content-Type':'application/json'},body:"+json.dumps(json.dumps(payload))+"}).then(r=>r.status)")
    assert status==409,status
    import sqlite3
    with sqlite3.connect(env['DB_PATH']) as connection:
        assert connection.execute('SELECT COUNT(*) FROM Responses WHERE session_id=?',(meta['session_id'],)).fetchone()[0]==9
        original=connection.execute('SELECT pre_check_in FROM Responses WHERE id=?',(elena['response_id'],)).fetchone()[0]
        assert json.loads(original)['fatigue']==2
    goto('/dashboard?session_id='+meta['session_id'])
    wait("document.querySelectorAll('article.attention-card').length===12")
    click('QR и управление тренировкой');click('Завершить тренировку')
    wait("document.body.innerText.includes('Снимок при завершении')")
    assert next(c for c in text_of_cards() if c['name']=='Павел Орлов')['color']=='gray'
    saved=text_of_cards()
    goto('/dashboard?session_id='+meta['session_id'])
    wait("document.querySelectorAll('article.attention-card').length===12")
    assert text_of_cards()==saved
    assert 'Чужой спортсмен' not in js('document.body.innerText')
    # Student recovery regressions use a separate club so the 12-person fixture stays intact.
    coach_token=js("localStorage.getItem('coach_token')")
    def coach_api(path, body=None, method='POST'):
        req=urllib.request.Request('http://127.0.0.1:8019/api'+path,
            data=json.dumps(body).encode() if body is not None else None,
            method=method, headers={'Authorization':'Bearer '+coach_token,'Content-Type':'application/json'})
        with urllib.request.urlopen(req,timeout=10) as response:
            return json.load(response)['data']
    from uuid import uuid4
    test_club=coach_api('/clubs',{'name':'Проверка восстановления входа'})
    consent=coach_api('/clubs/'+test_club['id']+'/consent',{'text':'Согласованный тестовый текст обработки вымышленных данных.'},'PUT')
    profiles=coach_api('/clubs/'+test_club['id']+'/athletes/import',{'request_id':str(uuid4()),'athletes':[{'display_name':'Тест Анна'},{'display_name':'Тест Борис'}]})
    training=coach_api('/sessions',{'trainer_id':'trainer-main','athlete_count':2,'club_id':test_club['id'],'roster_ids':[p['id'] for p in profiles]})
    student_entry='/register-athlete?session_id='+training['id']
    device_key='athlete-device:'+test_club['id']
    def accept_consent():
        assert js("(() => {const e=[...document.querySelectorAll('label')].find(l=>l.textContent.includes('Я ознакомился'));if(!e)return false;e.querySelector('input').click();return true;})()")
    def answer_pre():
        for number in (2,3,2):
            wait("!!document.querySelector('button.ds-scale')")
            js("[...document.querySelectorAll('button.ds-scale')].find(b=>b.textContent.trim()==="+json.dumps(str(number))+").click()")
            time.sleep(.4)
        click('Нет боли');click('Отправить')
        wait("document.body.innerText.includes('До встречи') || document.body.innerText.includes('Спасибо') || document.body.innerText.includes('после тренировки') || location.pathname.includes('post-checkin')")
    goto(student_entry);wait("document.body.innerText.includes('Тест Анна')")
    click('Тест Анна');accept_consent();click('Это я, продолжить')
    wait("location.pathname.includes('pre-checkin') && !!document.querySelector('button.ds-scale')")
    original_device=js('localStorage.getItem('+json.dumps(device_key)+')')
    assert original_device
    js("[...document.querySelectorAll('button.ds-scale')].find(b=>b.textContent.trim()==='2').click()")
    wait("document.body.innerText.includes('Шаг 2 из 4')")
    # A failed identify request must preserve the permanent key and allow a retry.
    cdp('Network.enable')
    cdp('Network.setBlockedURLs',{'urls':['*identify*']})
    goto(student_entry);wait("!!document.querySelector('[role=alert]')")
    assert js('localStorage.getItem('+json.dumps(device_key)+')')==original_device
    cdp('Network.setBlockedURLs',{'urls':[]})
    click('Повторить');wait("document.body.innerText.includes('Ты — Тест Анна')")
    click('Это не я');click('Отмена — вернуться к сохранённому имени')
    wait("document.body.innerText.includes('Ты — Тест Анна')")
    assert js('localStorage.getItem('+json.dumps(device_key)+')')==original_device
    click('Это не я');click('Тест Борис');accept_consent();click('Это я, продолжить')
    wait("location.pathname.includes('pre-checkin') && document.body.innerText.includes('Шаг 1 из 4')")
    assert js('localStorage.getItem('+json.dumps(device_key)+')')==original_device
    answer_pre()
    goto(student_entry);wait("document.body.innerText.includes('Ты — Тест Борис')")
    click('Продолжить');wait("location.pathname.includes('post-checkin') && !!document.querySelector('button.ds-scale')")
    js("[...document.querySelectorAll('button.ds-scale')].find(b=>b.textContent.trim()==='7').click()")
    click('Отправить');wait("location.pathname==='/success'")
    goto(student_entry);wait("document.body.innerText.includes('Ты — Тест Анна')")
    click('Продолжить');wait("document.body.innerText.includes('Шаг 2 из 4')")
    # A's unfinished answers survive switching to B and back.
    assert js("document.body.innerText.includes('Тест Анна')")
    # Finish A's draft, change consent, and recover the same draft after re-entry.
    for number in (3,2):
        js("[...document.querySelectorAll('button.ds-scale')].find(b=>b.textContent.trim()==="+json.dumps(str(number))+").click()")
        time.sleep(.4)
    click('Нет боли')
    coach_api('/clubs/'+test_club['id']+'/consent',{'text':'Обновлённый согласованный текст обработки вымышленных данных.'},'PUT')
    click('Отправить');wait("!!document.querySelector('[role=alert]')")
    js("[...document.querySelectorAll('a')].find(a=>a.textContent.includes('Повторить вход и продолжить')).click()")
    wait("document.body.innerText.includes('Я ознакомился')")
    accept_consent();click('Продолжить')
    wait("document.body.innerText.includes('Шаг 4 из 4')")
    assert js("document.querySelector('button[aria-pressed=true]').textContent.includes('Нет боли')")
    click('Отправить')
    wait("document.body.innerText.includes('Основные ответы сохранены') || document.body.innerText.includes('после тренировки') || location.pathname.includes('post-checkin')")
    goto('/athlete-entry');wait("!!document.querySelector('input')")
    field('input','https://example.com/register-athlete?session_id=other');click('Открыть тренировку')
    wait("!!document.querySelector('[role=alert]')")
    field('input','http://127.0.0.1:5189'+student_entry);click('Открыть тренировку')
    wait("document.body.innerText.includes('Ты — Тест Анна')")
    goto('/register');wait("document.body.innerText.includes('Вход ученика')")
    goto('/register-athlete?session_id='+meta['legacy_active_id'])
    wait("document.body.innerText.includes('без списка участников')")
    assert not js("[...document.querySelectorAll('button')].some(b=>b.textContent.includes('Повторить'))")
    # Revoked access must be detected before showing any questionnaire.
    coach_api('/clubs/'+test_club['id']+'/athletes/'+profiles[0]['id']+'/devices/reset')
    goto('/post-checkin/'+training['id'])
    wait("!!document.querySelector('[role=alert]')")
    assert js("document.querySelectorAll('button.ds-scale').length===0")
    student_regressions='PASS'

    # Switch accounts through the real UI, not hand-signed JWTs.
    click('Выход')
    goto('/coach-login')
    wait("!!document.querySelector('#username')")
    field('#username','other.coach');field('#secret','other-browser-acceptance-only');click('Вход')
    wait("document.body.innerText.includes('Кабинет тренера')")
    wait("!document.body.innerText.includes('Восстановление')")
    wait("document.querySelectorAll('article.attention-card').length===1 && document.body.innerText.includes('Чужой спортсмен')")
    assert 'Иван Петров' not in js('document.body.innerText')
    assert 'Приёмка — 12' not in js('document.body.innerText')
    other_status=js("fetch('http://127.0.0.1:8019/api/sessions/"+meta['session_id']+"',{headers:{Authorization:'Bearer '+localStorage.getItem('coach_token')}}).then(r=>r.status)")
    assert other_status==403,other_status
    result={'student_recovery_regressions':student_regressions, 'real_account_switch_and_isolation':'PASS', 'automated_ready_seconds':ready_seconds,'human_30_second_acceptance':'NOT_RUN',
        'network_loss_after_commit':{'server_status_before_drop':200,'retry_status':409,'session_response_rows':9},
        'desktop_flag_reasons_visible_without_scrolling':visible_flag_reasons,
        'legacy_active_and_closed_ui':'PASS', 'browser_checks':'PASS'}
    (artifacts/'browser-result.json').write_text(json.dumps(result,ensure_ascii=False,indent=2))
    print('PASS: 12 athletes, exact counts/flags/summary, desktop/mobile, no hashes or instructions, phase-dependent missing status, actual response dropped after commit and retry=409, immutable closure.')
    print('Automated UI-ready seconds:',ready_seconds,'; real coach 30-second test: NOT RUN')
finally:
    for p in reversed(processes):
        try: os.killpg(p.pid, signal.SIGTERM)
        except ProcessLookupError: pass
    for p in processes:
        try: p.wait(timeout=5)
        except subprocess.TimeoutExpired: os.killpg(p.pid, signal.SIGKILL)
    logs.flush()
    if __import__('sys').exc_info()[0]:
        if 'artifacts' in globals():
            (artifacts/'browser-result.json').write_text(json.dumps({'browser_checks':'FAIL','human_30_second_acceptance':'NOT_RUN'}))
        logs.seek(0); print(logs.read()[-6000:])
    logs.close()
    work.cleanup()
