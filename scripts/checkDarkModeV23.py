from pathlib import Path
import os
import json,re
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1];src=root/'src'
# Import all styles in the React dependency order, including route-specific files.
files=['components/Home.css','privacy-entry-modal.css','registration-ux.css','pages/counselor/IndividualInventory.css','pages/counselor/CounselorTransfers.css','pages/counselor/CounselorTransfers.contrast-v16.css','counseling-calendar.css','staff-feature-access.css','phase9-monitoring.css','styles.css','theme.css','mobile-accessibility.css','mindtrack-dark-contrast-v9.css','mindtrack-counselor-contrast-close-v10.css','mindtrack-walkin-pale-contrast-v11.css','mindtrack-profile-contrast-v12.css','mindtrack-assessment-contrast-v14.css','mindtrack-assessment-input-contrast-v15.css','mindtrack-assessment-perquestion-close-v17.css','mindtrack-pdf-request-fixes.css','mindtrack-student-counselor-fixes.css']
common='\n'.join((src/f).read_text() for f in files)
# Include the actual late-rendered analytics style block, not just imported files.
app=(src/'App.jsx').read_text(); inline=app.split('<div className="analytics-page">',1)[1].split('<style>',1)[1].split('</style>',1)[0]; common+='\n'+inline.split('`',1)[1].rsplit('`',1)[0]
new=(src/'mindtrack-darkmode-visibility-v22.css').read_text()
# Reuse the original V22 rules retained in the print wrapper as comparison baseline.
old=new.split('/* Preserve the entire previous V22 cascade in print only. */\n@media print {\n',1)[1].rsplit('\n}',1)[0]
# Each fixture marks the visible text/control under test, using real class names.
checks=[]
def add(name,html):checks.append((name,html))
add('referral-action','<table class="referral-list-table superadmin-referral-table"><tbody><tr><td>Sample</td><td><button class="text-button" data-check>View Referral</button></td></tr></tbody></table>')
for cl in ['primary-button','secondary-button','text-button','danger-button-outline','danger-button','review-request-close-button','user-profile-close-button','profile-session-history-button selected','calendar-nav-button','auth-resend-button','pwa-status-action','mt-transfer-decline','mt-transfer-collapse']:
 add(cl,f'<button class="{cl}" data-check>Action</button>')
add('nested-button-label','<button class="primary-button"><span data-check>Submit</span></button>')
add('disabled','<button class="primary-button" data-check disabled>Unavailable</button>')
add('active-tab','<div class="inventory-tabs"><button class="active" data-check>Entries</button></div>')
add('icon-button','<button class="secondary-button"><svg class="lucide" data-check width="20" height="20" stroke="currentColor"><path d="M2 10 H18"/></svg></button>')
for cl in ['minimal-none','mild','moderate','moderately-severe','severe','extremely-severe','no-assessment','none']:
 add('severity-'+cl,f'<span class="priority {cl}" data-check>Severity</span>')
for cl in ['approved','pending','rejected']:
 add('approval-'+cl,f'<span class="account-approval-badge {cl}" data-check>Approval</span>')
for cl in ['assessment-count-badge','status','profile-role-badge','assigned-counselor-badge','transferred-profile-badge','sidebar-notification-badge','topbar-notification-badge','mt23-notification-count']:
 add(cl,f'<span class="{cl}" data-check>Count 3</span>')
for cl in ['error-box','success-box','notice','critical-notice','registration-approval-note','assessment-confidentiality-note','profile-approval-notice','mt-reminder-card','mt-reminder-overdue','monitoring-notification-banner']:
 add(cl,f'<div class="{cl}"><p data-check>Notification</p><strong data-check>Details</strong></div>')
for cl in ['text','password','email','date','search']:
 add('input-'+cl,f'<input type="{cl}" data-check placeholder="Enter value">')
add('readonly','<input data-check readonly value="Read only">')
add('disabled-input','<input data-check disabled value="Disabled">')
add('select','<select data-check><option>Option</option></select>')
add('textarea','<textarea data-check placeholder="Enter text">Sample text</textarea>')
add('calendar','<div class="mindtrack-calendar-shell"><button class="mindtrack-calendar-day selected" data-check>28 <small data-check>1 session</small></button></div>')
add('disabled-calendar','<div class="mindtrack-calendar-shell"><button class="mindtrack-calendar-day unavailable" disabled data-check>29</button></div>')
add('holiday','<button class="counseling-calendar-day holiday" data-check>Holiday</button>')
add('assessment-review','<div class="review-request-modal assessment-history-review-modal"><div class="assessment-answer-instrument-heading"><h4 data-check>Instrument</h4></div><div class="assessment-answer-response"><small data-check>Answer</small><strong data-check>Response</strong></div><div class="assessment-answer-difficulty"><span data-check>Difficulty</span></div></div>')
add('profile-review','<div class="user-profile-modal"><div class="profile-assessment-remark"><p data-check>Remark</p></div><div class="profile-assessment-score-list"><span data-check>Score</span></div></div>')
add('inventory-dialog','<div class="individual-inventory"><dialog open class="inventory-modal mt-inventory-detail-modal mt-counselor-native-dialog"><header class="inventory-modal-head"><h2 data-check>Walk-in Case</h2></header><div class="mt-inventory-status-summary" data-case-status="Terminated"><strong data-check>Terminated</strong></div><div class="mt-inventory-dialog-footer"><button class="secondary-button" data-check>Close</button></div></dialog></div>')
add('transfer','<div class="mt-transfers"><div class="mt-transfer-stat"><strong data-check>Incoming</strong></div><div class="mt-transfer-stat"><strong data-check>Pending</strong></div><div class="mt-transfer-stat"><strong data-check>Approved</strong></div><span class="mt-transfer-status mt-transfer-status-pending" data-check>Pending approval</span><span class="mt-transfer-status mt-transfer-status-approved" data-check>Approved</span></div>')
add('followup-inline','<section class="mt23-followup-dialog" role="dialog" style="background:white;color:#17243b"><h2 data-check>Session details</h2><p class="mt23-followup-readonly" style="background:#f1f5f9" data-check>Read only</p><div class="mt23-followup-status" style="background:#f0f5fc"><label data-check>Status</label></div></section>')
add('schedule-inline','<div class="mt23-schedule-icon" style="background:#eef4ff;color:#1d4ed8"><svg class="lucide" data-check width="20" height="20" stroke="currentColor"><path d="M2 10 H18"/></svg></div><span class="mt23-schedule-status" data-status="Pending approval" style="background:#fff7e6;color:#92400e" data-check>Pending</span><span class="mt23-schedule-warning" style="background:#fff7e6" data-check>Conflict</span><span class="mt23-schedule-success" style="background:#ecfdf5" data-check>Transferred</span>')
add('assigned-inline','<div class="mt23-assigned-counselor-note" style="background:#f6f8fb;color:#566174"><strong data-check>Assigned counselor</strong></div>')
add('analytics','<div class="analytics-page"><div class="analytics-scope-card"><strong data-check>Scope</strong></div><div class="analytics-chart-row"><span class="analytics-series-name" data-check>Series</span><b data-check>5</b></div></div>')
add('dashboard-stat','<div class="stat-card stat-card-severe"><strong data-check>5</strong><span data-check>Severe</span><div data-check>Icon</div></div>')
add('student-vacant','<div class="student-vacant-day"><summary><small data-check>Vacant hours</small></summary></div>')
add('session-history','<section class="mindtrack-history-screen" style="background:#f2f7fd"><header class="mindtrack-history-screen-header" style="background:#fff"><h2 data-check>History</h2></header><div class="mindtrack-history-screen-request" style="background:#f8fbff"><strong data-check>Session</strong></div></section>')
add('referral-slip','<div class="referral-slip-details"><div class="referral-meta-item"><strong data-check>Referral</strong></div><button class="referral-slip-toggle" data-check>View slip</button></div>')
add('pwa','<div class="pwa-status"><strong data-check>Install MindTrack</strong><span data-check>Install application</span><button class="pwa-status-close" data-check>×</button><button class="pwa-status-action" data-check>Install</button></div>')
add('theme-toggle','<button class="mindtrack-theme-toggle"><span data-check>Light Mode</span></button>')
public_checks=[('login','<div class="auth-page"><div class="auth-card"><h2 data-check>MindTrack</h2><label data-check>Email</label><input data-check type="email" placeholder="Email"><button class="primary-button" data-check>Login</button><button class="secondary-button auth-resend-button" data-check>Resend verification email</button><div class="error-box" data-check>Error message</div></div></div>'),('registration','<div class="mindtrack-registration"><div class="mt-reg-form-header"><div class="mt-reg-verification-note"><p data-check>Verification</p></div></div><div class="registration-grid"><label data-check>Full name</label><input data-check placeholder="Name"></div><div class="registration-privacy-check"><span data-check>Privacy</span></div></div>'),('privacy','<div class="mt-entry-dialog"><h2 data-check>Before you continue</h2><p data-check>Notice</p><button class="mt-entry-accept" data-check>Agree</button><a href="#" class="mt-entry-policy" data-check>Policy</a></div>'),('idle','<div role="alertdialog" aria-labelledby="mindtrack-idle-title"><div class="mt23-idle-dialog" style="background:#fff;color:#10224b"><h2 id="mindtrack-idle-title" data-check>Session expiring</h2><p data-check>Warning</p></div></div>'),('home','<div class="home-page"><div class="home-shell"><div class="home-header"><span class="home-brand-name" data-check>MindTrack</span></div><div class="home-main"><h1 data-check>Welcome</h1><a href="#" class="home-button home-button-secondary" data-check>Login</a><div class="home-service-item"><p data-check>Service</p></div></div></div></div>'),('password','<div class="auth-card"><div class="mindtrack-password-field"><input type="password" data-check><button class="mindtrack-password-toggle" data-check>Show</button><p class="mindtrack-password-hint" data-tone="error" data-check>Invalid password</p></div></div>')]
# Pixel-independent WCAG contrast from browser computed CSS; compositing transparent backgrounds.
js=r'''(els)=>{const rgb=s=>{let a=s.match(/[\d.]+/g);return a? a.map(Number):[0,0,0,0]};const blend=(fg,bg)=>{let a=fg[3]??1;return [0,1,2].map(i=>fg[i]*a+bg[i]*(1-a));};const lum=c=>c.slice(0,3).map(x=>x/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4).reduce((a,x,i)=>a+x*[.2126,.7152,.0722][i],0);return els.map(e=>{let s=getComputedStyle(e),a=e,stack=[];while(a){stack.push(rgb(getComputedStyle(a).backgroundColor));a=a.parentElement;}let bg=stack.reverse().reduce((b,f)=>blend(f,b),[255,255,255]);let fg=rgb(e.tagName.toLowerCase()==='svg'?s.stroke:s.webkitTextFillColor);if(fg.length<3)fg=rgb(s.color);let c=blend(fg,bg),l=[lum(c),lum(bg)].sort((a,b)=>a-b);return {name:e.className.baseVal||e.className||e.tagName,fg:s.webkitTextFillColor,bg:s.backgroundColor,effectiveBg:bg,ratio:(l[1]+.05)/(l[0]+.05),opacity:s.opacity,outline:s.outlineStyle,outlineColor:s.outlineColor,backgroundImage:s.backgroundImage};});}'''
def fixture(items,role=None):
 body=''.join(f'<div data-fixture="{name}" style="margin:12px">{h}</div>' for name,h in items)
 if role:body=f'<div class="app-shell" data-mindtrack-role="{role}"><main class="content">{body}</main></div>'
 return '<!doctype html><html data-theme="dark"><body>'+body+'</body></html>'
roles=['student','counselor','teaching','non_teaching','super_admin']
fail=[];count=0;minimum=99;light_count=0;print_count=0;state_count=0
with sync_playwright() as p:
 exe=os.environ.get('CHROMIUM_EXECUTABLE') or ('/usr/bin/chromium' if Path('/usr/bin/chromium').exists() else None)
 b=p.chromium.launch(executable_path=exe,args=['--no-sandbox']);page=b.new_page(viewport={'width':1366,'height':900})
 for width in (1366,390):
  page.set_viewport_size({'width':width,'height':900})
  for role,items in [(r,checks) for r in roles]+[(None,public_checks)]:
   page.set_content(fixture(items,role));page.add_style_tag(content=common);legacy=page.add_style_tag(content=old)
   page.evaluate("document.documentElement.dataset.theme='light'")
   page.wait_for_timeout(380)
   light_before=page.locator('[data-check]').evaluate_all(js)
   legacy.evaluate('(e)=>e.remove()');fresh=page.add_style_tag(content=new)
   page.wait_for_timeout(380)
   light_after=page.locator('[data-check]').evaluate_all(js)
   light_count+=len(light_after)
   if light_before!=light_after:fail.append((width,role,'light mode changed'))
   page.evaluate("document.documentElement.dataset.theme='dark'")
   page.wait_for_timeout(380)
   for name,_ in items:
    for v in page.locator(f'[data-fixture="{name}"] [data-check]').evaluate_all(js):
     count+=1;minimum=min(minimum,v['ratio'])
     if v['ratio']<4.5:fail.append((width,role,name,v))
   if width==1366 and role=='super_admin':
    page.emulate_media(media='print');page.wait_for_timeout(380);print_new=page.locator('[data-check]').evaluate_all(js);fresh.evaluate('(e)=>e.remove()');page.add_style_tag(content=old);page.wait_for_timeout(380);print_old=page.locator('[data-check]').evaluate_all(js);print_count=len(print_old)
    if print_new!=print_old:fail.append(('print changed',))
    page.emulate_media(media='screen')
 # hover, focus and disabled in isolation, no overlapping test modal fixtures.
 for cl in ['text-button','primary-button','secondary-button','danger-button-outline','review-request-close-button','mt-transfer-decline']:
  page.set_content(fixture([('control',f'<table class="superadmin-referral-table"><tbody><tr><td><button class="{cl}" data-check>Action</button></td></tr></tbody></table>')],'super_admin'));page.add_style_tag(content=common);page.add_style_tag(content=new);el=page.locator('[data-check]');el.hover();page.wait_for_timeout(250)
  vals=el.evaluate('(e)=>getComputedStyle(e).backgroundColor');v=el.evaluate_all(js)[0];state_count+=1
  if v['ratio']<4.5:fail.append(('hover',cl,v))
  page.mouse.move(0,0);page.keyboard.press('Tab');page.wait_for_timeout(250);v=el.evaluate_all(js)[0];state_count+=1
  if v['ratio']<4.5 or v['outline']!='solid':fail.append(('focus',cl,v))
  el.evaluate('(e)=>e.disabled=true');page.wait_for_timeout(250);v=el.evaluate_all(js)[0];state_count+=1
  if v['ratio']<4.5 or v['opacity']!='1':fail.append(('disabled',cl,v))
 b.close()
print(json.dumps({'dark_checks':count,'lowest_dark_ratio':round(minimum,2),'light_comparisons':light_count,'print_comparisons':print_count,'state_checks':state_count,'failures':fail[:30],'total_failures':len(fail)},indent=2));assert not fail
