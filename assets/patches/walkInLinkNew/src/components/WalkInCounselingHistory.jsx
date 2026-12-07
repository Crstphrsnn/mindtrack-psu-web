import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { linkWalkInToOnline, listWalkInLinks } from '../services/individualInventoryService';

/** Only mount for the currently assigned counselor inside Counseling Requests. */
export default function WalkInCounselingHistory({studentId,consultationId}) {
  const navigate=useNavigate();
  const [data,setData] = useState({linked:[],candidates:[]});
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState('');
  const [refresh,setRefresh] = useState(0);
  useEffect(()=>{
    let live=true;
    if (!studentId || !consultationId) return undefined;
    setLoading(true);setError('');
    listWalkInLinks(studentId,consultationId).then(result=>{if(live)setData(result);})
      .catch(err=>{if(live)setError(err.message||'Walk-in history unavailable.');})
      .finally(()=>{if(live)setLoading(false);});
    return ()=>{live=false;};
  },[studentId,consultationId,refresh]);
  const connect=async id=>{
    if (!window.confirm('Confirm this walk-in record belongs to the registered student? Only proceed after verifying the student number or institutional email.')) return;
    setBusy(id);setError('');
    try {await linkWalkInToOnline({studentId,consultationId,inventoryId:id});setRefresh(n=>n+1);}
    catch(err){setError(err?.message||'Could not link the walk-in record.');}
    finally{setBusy('');}
  };
  if (!studentId || !consultationId) return null;
  const prior=(data.linked||[]).flatMap(record=>{
    // A pending->scheduled->rescheduled transition is the same session, not 3 visits.
    const sessions=(record.sessionHistory||[]).filter(session=>Number(session.sessionNumber)>0);
    const byNumber=new Map();
    for (const session of sessions) byNumber.set(Number(session.sessionNumber),session);
    if (!byNumber.size) return [{id:`${record.id}-record`,record,session:{status:record.status,date:record.date,time:record.time},unconfirmed:true}];
    return [...byNumber].map(([number,session])=>({id:`${record.id}-${number}`,record,session,unconfirmed:false}));
  }).sort((a,b)=>String(a.session.date||a.record.createdAt||'').localeCompare(String(b.session.date||b.record.createdAt||'')));
  return <section className="review-request-modal-card" style={{gridColumn:'1 / -1'}} aria-label="Linked walk-in counseling history">
    <h3>Walk-in + Online Counseling History</h3>
    <p>Earlier walk-in visits are shown here before online follow-ups. Existing online session numbering stays unchanged. Private notes are counselor-only.</p>
    {loading ? <p>Checking previous walk-in records…</p> : <>
      {error && <p role="alert">{error}</p>}
      {prior.length ? <ol>{prior.map((item,index)=><li key={item.id}>
        <strong>{item.unconfirmed ? 'Earlier walk-in entry' : `Walk-in session ${index+1}`}</strong> — {item.session.status||'Recorded'} · {item.session.date||item.record.createdAt?.slice(0,10)||'Date not recorded'} {item.session.time||''}
        {' '}<button type="button" className="secondary-button" style={{padding:'5px 9px',marginLeft:8}}
          onClick={()=>navigate('/individual-inventory',{state:{inventoryEntryId:item.record.id}})}>View counselor record</button>
      </li>)}</ol> : <p>No linked walk-in session yet.</p>}
      {prior.length>0 && <p><strong>Online counseling request:</strong> follows the recorded walk-in history. Existing online session numbers are retained to avoid altering saved records.</p>}
      {(data.candidates||[]).length>0 && <div><strong>Matching earlier walk-in records — please verify:</strong>
        {(data.candidates||[]).map(item=><div key={item.id} style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:12,flexWrap:'wrap',marginTop:10}}>
          <span>{item.studentName} · {item.status} · Matched by {item.matchBy}</span>
          <button type="button" className="secondary-button" disabled={Boolean(busy)} onClick={()=>connect(item.id)}>
            {busy===item.id?'Linking…':'Verify & Link Walk-in'}</button></div>)}</div>}
      <p style={{fontSize:12}}>If an earlier entry is missing, open Walk-in Counseling and add its Student Number or Institutional Email. Name-only matching is intentionally disabled.</p>
    </>}
  </section>;
}
