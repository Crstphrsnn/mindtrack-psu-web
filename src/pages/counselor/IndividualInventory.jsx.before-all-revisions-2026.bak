import React, { useMemo, useState } from 'react';
import { useRows } from '../../hooks/useRows';
import { useAuth } from '../../context/AuthContext';
import { createIndividualInventory, updateIndividualInventory, emptyInventoryForm } from '../../services/individualInventoryService';
import './IndividualInventory.css';

const FIELDS = [
  ['studentName','Name','text'], ['address','Address','text'], ['program','Course / Program','text'],
  ['age','Age','number'], ['sex','Sex','select'], ['civilStatus','Civil Status','select'],
  ['contactNumber','Contact Number','tel'], ['emergencyName','Emergency Contact Name','text'],
  ['emergencyAddress','Emergency Contact Address','text'], ['emergencyContact','Emergency Contact Number','tel'],
  ['emergencyOccupation','Emergency Contact Occupation','text'], ['emergencyRelationship','Relationship','text']
];
const NOTE_FIELDS = [
  ['caseHistory','Case History'], ['sessionSummary','Summary of Counseling Sessions'],
  ['counselorObservation',"Counselor's Observation"], ['recommendations','Recommendations']
];
const dateText = value => {
  const date = new Date(value || 0);
  return Number.isFinite(date.getTime()) && value ? date.toLocaleDateString('en-PH',{year:'numeric',month:'short',day:'numeric'}) : '—';
};

export default function IndividualInventory() {
  const { user } = useAuth();
  const entries = useRows('individualInventory');
  const students = useRows('users', { role: 'student' });
  const [tab,setTab] = useState('entries');
  const [filterProgram,setFilterProgram] = useState('');
  const [sort,setSort] = useState('newest');
  const [search,setSearch] = useState('');
  const [form,setForm] = useState({ ...emptyInventoryForm(),studentId:'' });
  const [editingId,setEditingId] = useState('');
  const [selected,setSelected] = useState(null);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState('');
  const [error,setError] = useState('');

  const programs = useMemo(() => [...new Set(entries.map(row => row.program).filter(Boolean))].sort(),[entries]);
  const visible = useMemo(() => entries.filter(row =>
    (!filterProgram || row.program === filterProgram) &&
    [row.studentName,row.program].some(value => String(value || '').toLowerCase().includes(search.toLowerCase().trim()))
  ).sort((a,b) => sort === 'name'
    ? String(a.studentName || '').localeCompare(String(b.studentName || ''))
    : (sort === 'oldest' ? 1 : -1) * (new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime())
  ), [entries,filterProgram,search,sort]);

  const set = (key,value) => setForm(old => ({ ...old,[key]:value }));
  const beginNew = () => {setForm({...emptyInventoryForm(),studentId:''});setEditingId('');setSelected(null);setError('');setMessage('');setTab('new');};
  const beginEdit = entry => {setForm({...emptyInventoryForm(),...entry});setEditingId(entry.id);setSelected(null);setError('');setMessage('');setTab('new');};
  const linked = form.studentId && students.find(student => student.id === form.studentId);
  const canUpdate = !editingId || !linked || linked.assignedCounselorId === user?.id;

  const chooseStudent = id => {
    const row = students.find(student => student.id === id);
    setForm(previous => ({...previous,studentId:id,
      studentName: row?.name || previous.studentName,
      address: row?.address || previous.address,
      program: row?.program || previous.program,
      contactNumber: row?.phone || row?.contactNumber || previous.contactNumber
    }));
  };

  const save = async event => {
    event.preventDefault();
    if (!canUpdate || busy) return;
    setBusy(true); setError('');setMessage('');
    try {
      if (editingId) await updateIndividualInventory(editingId,form);
      else await createIndividualInventory(form);
      setMessage(editingId ? 'Inventory entry updated successfully.' : 'New inventory entry saved successfully.');
      setEditingId('');setForm({...emptyInventoryForm(),studentId:''});setTab('entries');
    } catch(e) {setError(e?.message || 'Unable to save inventory entry.');}
    finally {setBusy(false);}
  };
  return <div className="individual-inventory">
    <div className="inventory-heading"><div><h1>Individual Inventory</h1><p>Private counselor records — available only to the currently assigned counselor.</p></div></div>
    <div className="inventory-tabs" role="tablist" aria-label="Individual Inventory sections">
      <button type="button" className={tab==='new'?'active':''} onClick={beginNew}>New Entry</button>
      <button type="button" className={tab==='entries'?'active':''} onClick={()=>{setTab('entries');setSelected(null);setError('');}}>My Entries ({entries.length})</button>
    </div>
    {message && <div role="status" className="success-box">{message}</div>}
    {error && <div role="alert" className="error-box">{error}</div>}
    {tab==='entries' ? <section className="panel">
      <div className="inventory-filters">
        <label>Program Filtering<select value={filterProgram} onChange={e=>setFilterProgram(e.target.value)}><option value="">All programs</option>{programs.map(p=><option key={p} value={p}>{p}</option>)}</select></label>
        <label>Sort By<select value={sort} onChange={e=>setSort(e.target.value)}><option value="newest">Newest entries</option><option value="oldest">Oldest entries</option><option value="name">Name A–Z</option></select></label>
        <label>Search<input type="search" placeholder="Student name or program" value={search} onChange={e=>setSearch(e.target.value)}/></label>
      </div>
      {entries.loading && <p>Loading entries…</p>}
      {entries.error && <div role="alert" className="error-box">{entries.error}</div>}
      {!entries.loading && !entries.error && visible.length===0 && <p>No inventory entries match these filters.</p>}
      <div className="inventory-cards">{visible.map(entry=><article className="inventory-card" key={entry.id}>
        <div><strong>{entry.studentName}</strong><p>{entry.program || 'Program not provided'}</p><small>Added: {dateText(entry.createdAt)}</small></div>
        <button className="secondary-button" type="button" onClick={()=>setSelected(entry)}>View Details</button>
      </article>)}</div>
    </section> : <form className="panel inventory-form" onSubmit={save}>
      <h2>{editingId?'Edit Inventory Entry':'New Inventory Entry'}</h2>
      <p>Link a registered student when available; otherwise create a manual counselor record. All entries are confidential.</p>
      {!editingId && <label>Registered student (optional)<select value={form.studentId} onChange={e=>chooseStudent(e.target.value)}><option value="">Manual / no linked account</option>{students.filter(s=>s.assignedCounselorId===user?.id).map(s=><option key={s.id} value={s.id}>{s.name} — {s.program || 'No program'}</option>)}</select></label>}
      <h3>Personal Information</h3>
      <div className="inventory-fields">{FIELDS.map(([key,label,type])=><label key={key}>{label}
        {type==='select' ? <select value={form[key] || ''} onChange={e=>set(key,e.target.value)}><option value="">Select (optional)</option>{(key==='sex'?['Female','Male','Intersex','Prefer not to say']:['Single','Married','Widowed','Separated','Prefer not to say']).map(v=><option key={v} value={v}>{v}</option>)}</select>
        : <input type={type} min={type==='number'?1:undefined} max={type==='number'?120:undefined} maxLength={300} required={key==='studentName'} value={form[key] || ''} onChange={e=>set(key,e.target.value)}/>}
      </label>)}</div>
      <h3>Counseling Documentation</h3>
      <div className="inventory-notes">{NOTE_FIELDS.map(([key,label])=><label key={key}>{label}<textarea rows={4} maxLength={5000} value={form[key] || ''} onChange={e=>set(key,e.target.value)}/></label>)}</div>
      {editingId && !canUpdate && <p role="alert">This student's assignment has changed. This entry is now read-only for the former counselor.</p>}
      <div className="inventory-actions"><button className="primary-button" disabled={busy || !canUpdate}>{busy?'Saving…':editingId?'Save Changes':'Submit Entry'}</button><button className="secondary-button" type="button" onClick={()=>setTab('entries')}>Cancel</button></div>
    </form>}
    {selected && <div className="inventory-modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setSelected(null);}}>
      <section className="inventory-modal panel" role="dialog" aria-modal="true" aria-label={`Inventory details for ${selected.studentName}`}>
        <div className="inventory-modal-head"><h2>{selected.studentName}</h2><button type="button" className="secondary-button" onClick={()=>setSelected(null)}>Close</button></div>
        <p><strong>Program:</strong> {selected.program || '—'} | <strong>Age:</strong> {selected.age || '—'} | <strong>Sex:</strong> {selected.sex || '—'}</p>
        <div className="inventory-detail-grid">{FIELDS.filter(([key])=>key!=='studentName').map(([key,label])=><div key={key}><strong>{label}</strong><p>{selected[key] || '—'}</p></div>)}</div>
        <div className="inventory-detail-grid">{NOTE_FIELDS.map(([key,label])=><div key={key}><strong>{label}</strong><p className="inventory-long-text">{selected[key] || 'No entry'}</p></div>)}</div>
        <div className="inventory-actions"><button type="button" className="primary-button" onClick={()=>beginEdit(selected)}>Edit Entry</button></div>
      </section>
    </div>}
  </div>;
}
