// Display labels are strings; never rewrite the persisted numeric session IDs.
export const WALK_IN_NOTE_FIELDS = Object.freeze(['counselorRemarks','caseHistory','sessionSummary','counselorObservation','recommendations']);
export const isTerminatedWalkIn = record => String(record?.status || '').trim().toLowerCase()==='terminated';
export const walkInSessionLabel = ordinal => ordinal > 1 ? `1.${ordinal-1}` : '1';

// A history entry is a status event, not necessarily a new counseling session.
// Keep the original event index to resolve the server-owned V55 documentation.
export function walkInSessions(record) {
  const history=Array.isArray(record?.sessionHistory) ? record.sessionHistory : [];
  if (!history.length) return record?.status ? [{...Object.fromEntries(['status','date','time'].map(k=>[k,record[k]||''])),key:'legacy',eventIndex:-1,label:walkInSessionLabel(Number(record.sessionNumber)||1),current:true,readOnly:isTerminatedWalkIn(record),documentation:record}] : [];
  const groups=[];
  for (const [eventIndex,event] of history.entries()) {
    if (!event || typeof event!=='object') continue;
    const number=Number(event.sessionNumber)||0;
    const last=groups.at(-1);
    // Legacy pending/approval events precede the first numbered visit, not a visit of their own.
    const preVisit=last?.number===0 && last.events.every(e=>['Pending approval','Approved','For review'].includes(e.status));
    if (!last || (last.number!==number && !(last.number===0 && number===1 && (preVisit || event.status!=='Follow-up Counseling')))) groups.push({number,events:[],eventIndex,key:String(eventIndex)});
    const group=groups.at(-1);
    group.number=number; group.events.push(event); group.eventIndex=eventIndex;
  }
  return groups.map((group,index)=>{
    const latest=group.events.at(-1);
    const appointment=group.events.findLast(e=>e.date && e.time);
    const current=index===groups.length-1;
    // Do not borrow another event's notes for historical sessions.
    const documentation=record.sessionDocumentation?.[group.eventIndex] || (current ? record : null);
    return {key:group.key,eventIndex:group.eventIndex,label:walkInSessionLabel(index+1),status:current ? record.status||latest.status : latest.status,
      date:latest.date||appointment?.date||'',time:latest.time||appointment?.time||'',current,readOnly:!current||isTerminatedWalkIn(record),documentation};
  });
}

// Recover only the known current case state when an older record has no event history.
export function legacyWalkInBaseline(before, nextStatus) {
  if (!before?.status || nextStatus!=='Follow-up Counseling' || ['Pending approval','Approved','For review'].includes(before.status) || before.sessionHistory?.length) return null;
  return {status:before.status,date:before.date||'',time:before.time||'',sessionNumber:Number(before.sessionNumber)||0,createdAt:before.updatedAt||before.createdAt||''};
}

export function isNewWalkInFollowUp(before, input) {
  return Boolean(before && !isTerminatedWalkIn(before) && input.status==='Follow-up Counseling' &&
    (before.status!==input.status || String(before.date||'')!==String(input.date||'') || String(before.time||'')!==String(input.time||'')));
}

// A new follow-up starts with blank documentation instead of copying prior notes.
// Reverting the scheduling change restores the prior draft.
export function changeWalkInEditor(before, draft, patch) {
  const next={...draft,...patch};
  const wasNew=isNewWalkInFollowUp(before,draft), isNew=isNewWalkInFollowUp(before,next);
  if (!wasNew && isNew) {
    next.previousSessionDraft=Object.fromEntries(WALK_IN_NOTE_FIELDS.map(key=>[key,draft[key]||'']));
    for(const key of WALK_IN_NOTE_FIELDS) next[key]='';
  } else if (wasNew && !isNew) {
    for(const key of WALK_IN_NOTE_FIELDS) next[key]=draft.previousSessionDraft?.[key] ?? before[key] ?? '';
    delete next.previousSessionDraft;
  }
  return next;
}
