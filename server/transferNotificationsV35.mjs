// Server-owned in-app notices. Called only for authorized writes in the same SQL transaction.
import { createHash } from 'node:crypto';
const validId = value => typeof value === 'string' && /^[A-Za-z0-9_:-]{1,128}$/.test(value);
const activeCounselor = user => user?.role === 'counselor' && user.approval_status === 'Approved' && !user.disabled && Boolean(user.email_verified_at);
const fail = () => Object.assign(new Error('Choose an active, verified receiving counselor.'), {status:409, code:'transfer/invalid-recipient'});

export function planTransferNotifications(actor, beforeMap, afterMap, keys) {
  if (!activeCounselor(actor) && !(actor?.role === 'super_admin' && actor.approval_status === 'Approved' && !actor.disabled && actor.email_verified_at)) return [];
  const events = [];
  for (const key of new Set(keys)) {
    if (!key.startsWith('transferRequests/')) continue;
    const id = key.slice('transferRequests/'.length);
    const before = beforeMap.get(key)?.data;
    const after = afterMap.get(key);
    if (!validId(id) || !after) continue;
    if (!before && after.status === 'Pending approval' && after.requestedById === actor.id) {
      if (!validId(after.targetCounselorId) || after.targetCounselorId === actor.id) throw fail();
      events.push({ownerId:after.targetCounselorId, sourceId:id, notificationType:'transfer_requested',
        title:'New counselor transfer request', message:'A student transfer request is awaiting your decision. Open Transfers to review the request.'});
    } else if (activeCounselor(actor) && before?.status === 'Pending approval' && after.status === 'Cancelled' &&
      before.targetCounselorId === actor.id && after.cancelledById === actor.id &&
      validId(before.requestedById) && before.requestedById !== actor.id) {
      events.push({ownerId:before.requestedById, sourceId:id, notificationType:'transfer_declined',
        title:'Counselor transfer request declined', message:'The receiving counselor declined your transfer request. The student remains assigned to you. Open Transfers to view the resolved request.'});
    }
  }
  return events;
}

export async function persistTransferNotifications(conn, actor, beforeMap, afterMap, keys, {row, saveDoc}) {
  const events = planTransferNotifications(actor,beforeMap,afterMap,keys);
  let count = 0;
  for (const event of events) {
    // Creation must target a real active counselor; decline never blocks because a former requester is inactive.
    const [[account] = []] = await conn.execute('SELECT id,role,approval_status,disabled,email_verified_at FROM accounts WHERE id=?', [event.ownerId]);
    if (event.notificationType === 'transfer_requested') {
      const directory = await row(conn,'counselorDirectory',event.ownerId);
      if (!activeCounselor(account) || directory?.data?.active !== true) throw fail();
    } else if (!activeCounselor(account)) continue;
    // Stable key ensures retries cannot create a second notice or reset its read state.
    const notificationId = 'transfer-v35-' + createHash('sha256').update(JSON.stringify([event.sourceId,event.notificationType,event.ownerId])).digest('hex');
    if (await row(conn,'notifications',notificationId,true)) continue;
    await saveDoc(conn,'notifications',notificationId,{
      ...event, sourceType:'transfer', transferRequestId:event.sourceId, targetPath:'/transfers',
      senderId:actor.id, senderRole:actor.role, read:false, cleared:false, createdAt:new Date().toISOString(),
    });
    count++;
  }
  return count;
}
