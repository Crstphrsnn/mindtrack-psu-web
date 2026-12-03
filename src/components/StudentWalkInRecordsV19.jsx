import { walkInSessions } from '../utils/walkInSessionsV57.mjs';
import React, { useEffect, useState } from 'react';
import { api } from '../services/api';

export function useStudentWalkInsV19() {
  const [state,setState] = useState({loading:true,error:'',records:[],hasActive:false});
  useEffect(()=>{
    let live=true;
    const reload=async()=>{
      try {
        const data=await api('/student/walkin/sync',{method:'POST'});
        if (live) setState({loading:false,error:'',records:Array.isArray(data.records)?data.records:[],hasActive:!!data.hasActive});
      } catch(error) {
        if (live) setState({loading:false,error:error.message||'Unable to verify walk-in history.',records:[],hasActive:false});
      }
    };
    void reload();
    const focus=()=>void reload();
    window.addEventListener('focus',focus);
    window.addEventListener('mindtrack:inventory-changed',focus);
    const timer=window.setInterval(()=>{if(!document.hidden) void reload();},30000);
    return ()=>{live=false;window.clearInterval(timer);window.removeEventListener('focus',focus);window.removeEventListener('mindtrack:inventory-changed',focus);};
  },[]);
  return state;
}
export function StudentWalkInRecordsV19({state,mode='active'}) {
  const visible=(state.records||[]).filter(record=>mode==='history'
    ? String(record.status||'').trim().toLowerCase()==='terminated'
    : String(record.status||'').trim().toLowerCase()!=='terminated');
  if (state.loading) return <section className="panel"><p>Checking linked walk-in counseling records…</p></section>;
  if (state.error) return <section className="panel"><p role="alert">Walk-in records unavailable: {state.error}</p></section>;
  if (!visible.length) return null;
  return <section className="panel" aria-label={mode==='history'?'Terminated walk-in counseling history':'Active walk-in counseling records'}>
    <h2>{mode==='history'?'Walk-in Counseling History':'Linked Walk-in Counseling — My Requests'}</h2>
    {visible.map(record=><article className="record-card mt-history-card" data-case-status={record.status} key={record.id}>
      <strong>Walk-in Counseling</strong>{' '}<span className="status">{record.status||'Pending approval'}</span>
      <p>{record.date||record.createdAt?.slice(0,10)||'Date not recorded'}{record.time?` · ${record.time}`:''}</p>
      <div className="mt-walkin-shared-remarks"><strong>Counselor Remarks</strong><p>{record.counselorRemarks || 'No counselor remarks posted yet.'}</p></div>
      {mode==='active'&&<p>This existing walk-in record is linked to your account. New counseling requests are unavailable until the counselor marks this case Terminated.</p>}
      {Array.isArray(record.sessionHistory)&&record.sessionHistory.length>0&&<details><summary>Session status history</summary>
        <ol>{walkInSessions(record).map((session,index)=><li key={`${record.id}-${index}`}>
          {`Session ${session.label}: `}{session.status||'Recorded'} — {session.date||'Date not recorded'} {session.time||''}
        </li>)}</ol></details>}
    </article>)}
  </section>;
}
