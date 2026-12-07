import { walkInSessions, isTerminatedWalkIn, isNewWalkInFollowUp, changeWalkInEditor, walkInSessionLabel } from '../../utils/walkInSessionsV57.mjs';
import { useLocation, useNavigate } from 'react-router-dom';
import { readScreenId, screenRouteWithParams } from '../../utils/screenDeepLink.mjs';
import { INVENTORY_STATUSES, APPOINTMENT_STATUSES } from '../../utils/inventoryStatus.mjs';
import { COLLEGE_OPTIONS, canonicalCollegeName, collegePrograms } from '../../config/collegeRoster';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useRows } from '../../hooks/useRows';
import { useAuth } from '../../context/AuthContext';
import { createIndividualInventory, updateIndividualInventory, emptyInventoryForm } from '../../services/individualInventoryService';
import './IndividualInventory.css';
import CounselorNativeDialog from '../../components/CounselorNativeDialog';

const FIELDS = [
  ['studentName','Name','text'], ['studentNumber','Student Number (for future account matching)','text'], ['studentEmail','Institutional Email (for future account matching)','email'], ['address','Address','text'], ['college','College','college'], ['program','Course & Program','program'],
  ['age','Age','number'], ['sex','Sex','select'], ['civilStatus','Civil Status','select'],
  ['contactNumber','Contact Number','tel'], ['emergencyName','Emergency Contact Name','text'],
  ['emergencyAddress','Emergency Contact Address','text'], ['emergencyContact','Emergency Contact Number','tel'],
  ['emergencyOccupation','Emergency Contact Occupation','text'], ['emergencyRelationship','Relationship','text']
];
const NOTE_FIELDS = [
  ['caseHistory','Case History'], ['sessionSummary','Summary of Counseling Sessions'],
  ['counselorObservation',"Counselor's Observation"], ['recommendations','Recommendations']
];
// Existing legacy statuses stay in stored records and history, not in the editor choices.
const inventoryEditForm = entry => ({ ...emptyInventoryForm(), ...entry,
  status: INVENTORY_STATUSES.includes(entry.status) ? entry.status : '' });
const dateText = value => {
  const date = new Date(value || 0);
  return Number.isFinite(date.getTime()) && value ? date.toLocaleDateString('en-PH',{year:'numeric',month:'short',day:'numeric'}) : '—';
};

export default function IndividualInventory() {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const openEntryId = readScreenId(location.search, 'entry');
  const editEntryId = readScreenId(location.search, 'edit');
  const updateView = updates => navigate(screenRouteWithParams(location, updates), { replace: true, state: null });
  const entries = useRows('individualInventory');
  const students = useRows('users', { role: 'student' });
  const [tab,setTab] = useState(() => new URLSearchParams(window.location.search).get('tab') === 'new' ? 'new' : 'entries');
  const [filterProgram,setFilterProgram] = useState('');
  const [filterCollege,setFilterCollege] = useState('');
  const [filterStatus,setFilterStatus] = useState('');
  const [sort,setSort] = useState('newest');
  const [search,setSearch] = useState('');
  const [form,setForm] = useState({ ...emptyInventoryForm(),studentId:'',status:'',date:'',time:'' });
  const [editingId,setEditingId] = useState('');
  const editBaseline = useRef(null);
  const [selected,setSelected] = useState(null);
  const [sessionSelection,setSessionSelection] = useState(null);
  useEffect(()=>{setSessionSelection(null);},[selected?.id]);
  useEffect(()=>{
    if (!selected || entries.loading) return;
    const current=entries.find(entry=>entry.id===selected.id);
    if (entries.error || !current) {setSelected(null);setSessionSelection(null);return;}
    if (JSON.stringify(current)!==JSON.stringify(selected)) setSelected(current);
  },[entries,selected]);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState('');
  const [error,setError] = useState('');
  const closingEntryV19Ref = useRef('');
  const closingEditV19Ref = useRef('');
  useEffect(()=>{if(!openEntryId)closingEntryV19Ref.current='';},[openEntryId]);
  useEffect(()=>{if(!editEntryId)closingEditV19Ref.current='';},[editEntryId]);

  useEffect(() => {
    const id = location.state?.inventoryEntryId || openEntryId;
    // A details URL can remain visible for one render during navigation.
    // Never reopen the details dialog while an edit is being opened/restored.
    if (editingId || editEntryId || closingEntryV19Ref.current === id) return;
    if (!id || entries.loading || entries.error) return;
    const entry = entries.find(row => row.id === id);
    if (entry && selected?.id !== entry.id) {
      setSelected(entry);
      setTab('entries');
      if (location.state?.inventoryEntryId) updateView({entry: entry.id, tab: null, edit: null});
    }
  }, [location.state?.inventoryEntryId, openEntryId, entries.loading, entries.error, entries.length, selected?.id, editingId, editEntryId]);
  useEffect(() => {
    if (!editEntryId || closingEditV19Ref.current === editEntryId || entries.loading || entries.error || user?.role === 'super_admin' || editingId === editEntryId) return;
    const entry = entries.find(row => row.id === editEntryId);
    if (entry) {editBaseline.current=entry;setForm(inventoryEditForm(entry));setEditingId(entry.id);setSelected(null);setTab('new');}
  }, [editEntryId, entries.loading, entries.error, entries.length, editingId, user?.role]);
  const isAdmin = user?.role==='super_admin';
  // Resolve against the latest authorized case, rather than retaining a copy of private notes.
  const activeSession = !isAdmin && selected && sessionSelection?.entryId===selected.id
    ? walkInSessions(selected).find(item=>item.key===sessionSelection.key) : null;
  const closeSession = () => setSessionSelection(null);
  const colleges = useMemo(() => [...new Set(entries.map(row=>row.college).filter(Boolean))].sort(),[entries]);
  const programs = useMemo(() => [...new Set(entries.map(row => row.program).filter(Boolean))].sort(),[entries]);
  const visible = useMemo(() => entries.filter(row =>
    (!filterCollege || row.college === filterCollege) &&
    (!filterStatus || (row.status||'Pending approval')===filterStatus) &&
    (!filterProgram || row.program === filterProgram) &&
    [row.studentName,row.program].some(value => String(value || '').toLowerCase().includes(search.toLowerCase().trim()))
  ).sort((a,b) => sort === 'name'
    ? String(a.studentName || '').localeCompare(String(b.studentName || ''))
    : (sort === 'oldest' ? 1 : -1) * (new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime())
  ), [entries,filterCollege,filterStatus,filterProgram,search,sort]);

  const set = (key,value) => setForm(old => editingId && ['date','time','status'].includes(key) ? changeWalkInEditor(editBaseline.current,old,{[key]:value}) : ({ ...old,[key]:value }));
  const setStatus = status => setForm(old=>changeWalkInEditor(editingId?editBaseline.current:null,old,{status,date:'',time:''}));
  const clinicalLocked=Boolean(editingId && (isTerminatedWalkIn(editBaseline.current) || isTerminatedWalkIn(entries.find(entry=>entry.id===editingId))));
  const newFollowUp=Boolean(editingId && isNewWalkInFollowUp(editBaseline.current,form));
  const editorSessionCount=editingId?walkInSessions(editBaseline.current).length:0;
  const priorVisit=editBaseline.current;
  const pendingFirstVisit=Number(priorVisit?.sessionNumber||0)===0 && ['Pending approval','Approved','For review'].includes(priorVisit?.status);
  const editorSessionLabel=walkInSessionLabel(Math.max(1,editorSessionCount+(newFollowUp&&!pendingFirstVisit?1:0)));
  const setCollege = value => setForm(old => ({ ...old,college:value,program:'' }));
  const availablePrograms = useMemo(() => collegePrograms(canonicalCollegeName(form.college)), [form.college]);
  const beginNew = () => {editBaseline.current=null;closingEntryV19Ref.current=selected?.id||openEntryId;closingEditV19Ref.current=editingId||editEntryId;setForm({...emptyInventoryForm(),studentId:'',status:'',date:'',time:''});setEditingId('');setSelected(null);setError('');setMessage('');setTab('new');updateView({tab:'new',entry:null,edit:null});};
  const beginEdit = entry => {if (isAdmin || busy || !entry?.id) return; closingEntryV19Ref.current=entry.id; closingEditV19Ref.current='';editBaseline.current=entry;setForm(inventoryEditForm(entry));setEditingId(entry.id);setSelected(null);setError('');setMessage('');setTab('new');updateView({tab:'new',entry:null,edit:entry.id});};
  const openDetails = entry => {closingEntryV19Ref.current='';setSelected(entry);setTab('entries');updateView({tab:null,entry:entry.id,edit:null});};
  const closeDetails = () => {closeSession();closingEntryV19Ref.current=selected?.id||openEntryId;updateView({entry:null});setSelected(null);};
  const closeEditor = () => {closingEntryV19Ref.current=selected?.id||openEntryId||closingEntryV19Ref.current;closingEditV19Ref.current=editingId||editEntryId;updateView({tab:null,entry:null,edit:null});setSelected(null);setEditingId('');setTab('entries');};
  const linked = form.studentId && students.find(student => student.id === form.studentId);
  const canUpdate = !editingId || !linked || linked.assignedCounselorId === user?.id;

  const chooseStudent = id => {
    const row = students.find(student => student.id === id);
    setForm(previous => ({...previous,studentId:id,
      studentName: row?.name || previous.studentName,
      studentNumber: row?.userNumber || previous.studentNumber,
      studentEmail: row?.email || previous.studentEmail,
      address: row?.address || previous.address,
      program: row?.program || previous.program,
      college: canonicalCollegeName(row?.department || row?.college || previous.college),
      contactNumber: row?.phone || row?.contactNumber || previous.contactNumber
    }));
  };

  const save = async event => {
    event.preventDefault();
    if (isAdmin || !canUpdate || busy) return;
    setBusy(true); setError('');setMessage('');
    try {
      if (editingId) await updateIndividualInventory(editingId,form);
      else await createIndividualInventory(form);
      setMessage(editingId ? 'Walk-in counseling entry updated successfully.' : 'New walk-in counseling entry saved successfully.');
      setForm({...emptyInventoryForm(),studentId:'',status:'',date:'',time:''});closeEditor();
    } catch(e) {setError(e?.message || 'Unable to save walk-in counseling entry.');}
    finally {setBusy(false);}
  };
  return <div className="individual-inventory">
    <div className="inventory-heading"><div><h1>{isAdmin ? 'Walk-in Counseling Cases' : 'Walk-in Counseling'}</h1><p>{isAdmin ? 'Student details and counseling status only. Confidential counselor notes remain hidden.' : 'Private counselor records — available only to the currently assigned counselor.'}</p></div></div>
    <div className="inventory-tabs" role="tablist" aria-label="Walk-in Counseling sections">
      {!isAdmin && <button type="button" className={tab==='new'?'active':''} disabled={busy} onClick={beginNew}>New Entry</button>}
      <button type="button" className={tab==='entries'?'active':''} disabled={busy} onClick={()=>{closeEditor();setError('');}}>{isAdmin ? 'All Cases' : 'My Entries'} ({entries.length})</button>
    </div>
    {message && <CounselorNativeDialog className="mt27-inventory-save mt-transfer-confirm mt-counselor-native-dialog" aria-labelledby="mt27-inventory-save-title" aria-describedby="mt27-inventory-save-message" onDismiss={()=>setMessage('')}>
      <svg className="mt27-save-check" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><path d="m7.5 12 3 3 6-6"/></svg>
      <h2 id="mt27-inventory-save-title">Saved successfully</h2>
      <p id="mt27-inventory-save-message">{message}</p>
      <button type="button" autoFocus className="primary-button" onClick={()=>setMessage('')}>OK</button>
    </CounselorNativeDialog>}
    {error && <div role="alert" className="error-box">{error}</div>}
    {(isAdmin || tab==='entries') ? <section className="panel">
      <div className="inventory-filters">
        {isAdmin && <label>College Filtering<select value={filterCollege} onChange={e=>setFilterCollege(e.target.value)}><option value="">All Colleges</option>{colleges.map(c=><option key={c} value={c}>{c}</option>)}</select></label>}
        <label>All Statuses<select value={filterStatus} onChange={e=>setFilterStatus(e.target.value)}><option value="">All statuses</option>{INVENTORY_STATUSES.map(status=><option key={status} value={status}>{status}</option>)}</select></label>
        <label>Program Filtering<select value={filterProgram} onChange={e=>setFilterProgram(e.target.value)}><option value="">All programs</option>{programs.map(p=><option key={p} value={p}>{p}</option>)}</select></label>
        <label>Sort By<select value={sort} onChange={e=>setSort(e.target.value)}><option value="newest">Newest entries</option><option value="oldest">Oldest entries</option><option value="name">Name A–Z</option></select></label>
        <label>Search<input type="search" placeholder="Student name or program" value={search} onChange={e=>setSearch(e.target.value)}/></label>
      </div>
      {entries.loading && <p>Loading entries…</p>}
      {entries.error && <div role="alert" className="error-box">{entries.error}</div>}
      {!entries.loading && !entries.error && visible.length===0 && <p>No walk-in counseling entries match these filters.</p>}
      <div className="inventory-cards">{visible.map(entry=><article className="inventory-card" data-case-status={entry.status} key={entry.id}>
        <div><strong>{entry.studentName}</strong><p>{entry.college || 'College not specified'} · {entry.program || 'Program not provided'}</p><small>Status: {entry.status || 'Pending approval'}{entry.date && entry.time ? ` · ${entry.date} ${entry.time}` : ''}</small><small>Added: {dateText(entry.createdAt)}</small></div>
        <button className="secondary-button" type="button" onClick={()=>openDetails(entry)}>View Details</button>
      </article>)}</div>
    </section> : <form className="panel inventory-form" onSubmit={save}>
      <h2>{editingId?'Edit Walk-in Counseling Entry':'New Walk-in Counseling Entry'}</h2>
      <p>Link a registered student when available; otherwise enter the student number or PSU institutional email so the assigned counselor can later connect the walk-in visit with an online request. Avoid sharing private case notes.</p>
      {!editingId && <label>Registered student (optional)<select value={form.studentId} onChange={e=>chooseStudent(e.target.value)}><option value="">Manual / no linked account</option>{students.filter(s=>s.assignedCounselorId===user?.id).map(s=><option key={s.id} value={s.id}>{s.name} — {s.program || 'No program'}</option>)}</select></label>}
      <h3>Personal Information</h3>
      <div className="inventory-fields">{FIELDS.map(([key,label,type])=><label key={key}>{label}
        {type==='college' ? <select value={form.college || ''} onChange={e=>setCollege(e.target.value)}><option value="">Select college</option>{form.college && !COLLEGE_OPTIONS.includes(form.college) && <option value={form.college} disabled>Previously saved college (choose current college)</option>}{COLLEGE_OPTIONS.map(c=><option key={c} value={c}>{c}</option>)}</select>
        : type==='program' ? <select value={form.program || ''} disabled={!form.college || !COLLEGE_OPTIONS.includes(form.college)} onChange={e=>set('program',e.target.value)}><option value="">{form.college ? 'Select course / program' : 'Select a college first'}</option>{form.program && !availablePrograms.includes(form.program) && <option value={form.program} disabled>Previously saved program (choose current program)</option>}{availablePrograms.map(p=><option key={p} value={p}>{p}</option>)}</select>
        : type==='select' ? <select value={form[key] || ''} onChange={e=>set(key,e.target.value)}><option value="">Select (optional)</option>{key==='sex' && form.sex && !['Female','Male','Prefer not to say'].includes(form.sex) && <option value={form.sex} disabled>Previously saved value (choose a current option)</option>}{(key==='sex'?['Female','Male','Prefer not to say']:['Single','Married','Widowed','Separated','Prefer not to say']).map(v=><option key={v} value={v}>{v}</option>)}</select>
        : <input type={type} min={type==='number'?1:undefined} max={type==='number'?120:undefined} maxLength={300} required={key==='studentName'} value={form[key] || ''} onChange={e=>set(key,e.target.value)}/>}
      </label>)}</div>
      <h3>Counseling Status · Session {editorSessionLabel}</h3>
      {clinicalLocked && <p className="mt57-session-notice" role="status"><strong>Terminated · Read-only</strong> — Status, remarks and private counseling notes are locked. Only student details may be corrected.</p>}
      {newFollowUp && <p className="mt57-session-notice"><strong>New follow-up · Session {editorSessionLabel}</strong> — Enter new notes and remarks for this session. Previously saved documentation stays unchanged. To revise the current session, restore its original schedule first.</p>}
      {!clinicalLocked && editingId && !newFollowUp && <p className="inventory-hint">Save any notes for the current session before scheduling the next follow-up.</p>}
      <div className="inventory-status-controls">
        <label>Select Status<select required value={form.status} disabled={clinicalLocked} onChange={e=>setStatus(e.target.value)}><option value="" disabled hidden>Select counseling status</option>{INVENTORY_STATUSES.map(v=><option key={v} value={v}>{v}</option>)}</select></label>
        {editingId && !form.status && <p className="inventory-hint">This entry has a previously saved status. Choose one of the current statuses to save changes. Previous records and session history will remain intact.</p>}
        {APPOINTMENT_STATUSES.includes(form.status) && <>
          <label>Appointment Date<input aria-label="Appointment date" required type="date" disabled={clinicalLocked} value={form.date||''} onChange={e=>set('date',e.target.value)}/></label>
          <label>Appointment Time<input aria-label="Appointment time" required type="time" disabled={clinicalLocked} value={form.time||''} onChange={e=>set('time',e.target.value)}/></label>
        </>}
        {form.status==='Follow-up Counseling' && <p className="inventory-hint">Saving a new follow-up schedule records a numbered session. Previous sessions remain in history.</p>}
      </div>
      <label className="inventory-student-remarks">Counselor Remarks
        <textarea rows={4} maxLength={5000} readOnly={clinicalLocked} value={form.counselorRemarks || ''} onChange={e=>set('counselorRemarks',e.target.value)} aria-describedby="walkin-remarks-hint" />
        <small id="walkin-remarks-hint" className="inventory-hint">Visible to the linked student. A new or changed remark sends a notification when a student account is linked. For manual entries, remarks become visible after verified linking. Keep confidential notes in Counseling Documentation below.</small>
      </label>
      <h3>Counseling Documentation</h3>
      <div className="inventory-notes">{NOTE_FIELDS.map(([key,label])=><label key={key}>{label}<textarea rows={4} maxLength={5000} readOnly={clinicalLocked} value={form[key] || ''} onChange={e=>set(key,e.target.value)}/></label>)}</div>
      {editingId && !canUpdate && <p role="alert">This student's assignment has changed. This entry is now read-only for the former counselor.</p>}
      <div className="inventory-actions"><button className="primary-button" disabled={busy || !canUpdate}>{busy?'Saving…':editingId?'Save Changes':'Submit Entry'}</button><button className="secondary-button" type="button" disabled={busy} onClick={closeEditor}>Cancel</button></div>
    </form>}
    {selected && <CounselorNativeDialog className={`inventory-modal panel mt-inventory-detail-modal mt-counselor-native-dialog${isAdmin ? "" : " mt31-walkin-details"}`} role="dialog" aria-modal="true" aria-label={`Walk-in counseling details for ${selected.studentName}`} onDismiss={closeDetails}>
        <header className="inventory-modal-head"><div><small>WALK-IN COUNSELING · CASE DETAILS</small><h2>{selected.studentName}</h2></div><button type="button" autoFocus className="secondary-button" onClick={closeDetails}>Close</button></header>
        <div className="mt-inventory-dialog-body">
          <div className="mt-inventory-status-summary" data-case-status={selected.status}><div><small>Current status</small><strong>{selected.status || 'Pending approval'}</strong></div><div><small>Appointment</small><strong>{selected.date && selected.time ? `${selected.date} · ${selected.time}` : 'No appointment'}</strong></div></div>
          <section className="mt-inventory-detail-section"><h3>Student information</h3><div className="inventory-detail-grid">{FIELDS.slice(1,10).map(([key,label])=><div key={key}><strong>{label}</strong><p>{selected[key] || '—'}</p></div>)}</div></section>
          <section className="mt-inventory-detail-section"><h3>Emergency contact</h3><div className="inventory-detail-grid">{FIELDS.slice(10).map(([key,label])=><div key={key}><strong>{label}</strong><p>{selected[key] || '—'}</p></div>)}</div></section>
          {!isAdmin && <section className="mt-inventory-detail-section"><h3>Counselor Remarks</h3><p className="inventory-long-text">{selected.counselorRemarks || 'No counselor remarks recorded.'}</p></section>}
          {!isAdmin && <section className="mt-inventory-detail-section"><h3>Confidential counseling documentation</h3><div className="inventory-detail-grid">{NOTE_FIELDS.map(([key,label])=><div key={key}><strong>{label}</strong><p className="inventory-long-text">{selected[key] || 'No entry'}</p></div>)}</div></section>}
          <section className="mt-inventory-detail-section"><h3>Session History</h3>{!isAdmin && <p className="inventory-hint">Initial counseling is Session 1. Follow-ups are numbered 1.1, 1.2, and so on. Each session retains its own documentation.</p>}
          {isAdmin ? <p>Private session history is not accessible in Super Admin view.</p> : walkInSessions(selected).length ? <ol className="mt-inventory-session-list mt57-session-list mt58-session-list">{walkInSessions(selected).map((item,i)=><li key={item.key}>
            <button type="button" className="mt58-session-open" aria-haspopup="dialog" onClick={event=>{event.currentTarget.focus({preventScroll:true});setSessionSelection({entryId:selected.id,key:item.key});}}>
              <span className="mt57-session-heading"><strong>Session {item.label} — {i===0?'Initial Counseling':'Follow-up Counseling'}</strong><span className="mt57-session-status">{item.status || 'Recorded'}{item.readOnly?' · Read-only':''}</span></span>
              <span className="mt58-session-card-bottom"><span>{item.date || 'No appointment'} {item.time || ''}</span><span className="mt58-session-link">View details <span aria-hidden="true">›</span></span></span>
            </button>
          </li>)}</ol> : <p>No recorded sessions yet.</p>}
          </section>
        </div>
        <footer className="mt-inventory-dialog-footer">{!isAdmin && <button type="button" className="primary-button" onClick={()=>beginEdit(selected)}>{isTerminatedWalkIn(selected)?'Edit Student Details':'Edit Entry'}</button>}<button type="button" className="secondary-button" onClick={closeDetails}>Close</button></footer>
      </CounselorNativeDialog>}
    {activeSession && <CounselorNativeDialog className="mt58-session-dialog mt-counselor-native-dialog" role="dialog" aria-modal="true" aria-labelledby="mt58-session-title" onDismiss={closeSession}>
      <header className="mt58-session-header">
        <div className="mt58-session-heading"><small>WALK-IN COUNSELING · SESSION DETAILS</small><h2 id="mt58-session-title">Session {activeSession.label} — {activeSession.label==='1'?'Initial Counseling':'Follow-up Counseling'}</h2><p>{selected.studentName}</p></div>
        <button type="button" autoFocus className="mt58-session-close" aria-label="Close session details" onClick={closeSession}><svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
      </header>
      <div className="mt58-session-body">
        <div className="mt58-session-summary"><div><small>Appointment</small><strong>{activeSession.date || 'No appointment'} {activeSession.time || ''}</strong></div><div><small>Session status</small><strong>{activeSession.status || 'Recorded'}</strong></div>{activeSession.readOnly && <span className="mt57-session-status">Read-only</span>}</div>
        <section className="mt-inventory-detail-section"><h3>Request Details</h3><div className="inventory-detail-grid">{[['Student',selected.studentName],['College / Office',selected.college],['Program',selected.program],['Mode','Walk-in']].map(([label,value])=><div key={label}><strong>{label}</strong><p>{value || '—'}</p></div>)}</div><small>Student and college information is from the current case profile.</small></section>
        <section className="mt-inventory-detail-section"><h3>Counselor Review</h3><div className="inventory-detail-grid"><div><strong>Status at this session</strong><p>{activeSession.status}</p></div><div><strong>Counselor remarks / instructions</strong><p className="inventory-long-text">{activeSession.documentation ? activeSession.documentation.counselorRemarks || 'No remarks recorded.' : 'Historical remarks were not separately saved.'}</p></div></div></section>
        <section className="mt-inventory-detail-section"><h3>Private Counseling Notes</h3><div className="inventory-detail-grid">{NOTE_FIELDS.map(([key,label])=><div key={key}><strong>{label}</strong><p className="inventory-long-text">{activeSession.documentation ? activeSession.documentation[key] || 'No entry' : 'Not separately recorded'}</p></div>)}</div>{!activeSession.documentation && <p>Separate notes were not saved for this older session. Current case notes are not attributed to this session.</p>}</section>
        <small className="mt57-session-notice">{activeSession.readOnly?'Read-only · Status, remarks and private notes are locked.':'Current session documentation can be updated through Edit Entry.'}</small>
      </div>
      <footer className="mt58-session-footer"><button type="button" className="secondary-button" onClick={closeSession}>Back to Session History</button></footer>
    </CounselorNativeDialog>}
  </div>;
}
