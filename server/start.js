import { startAccountApprovalEmailWorker } from './accountApprovalEmailWorkerV56.mjs';
import { app } from './app.js';
import { startAccountRejectionEmailWorker } from './accountRejectionWorkerV25.mjs';
import { startScheduleReminderWorker } from './scheduleReminderWorker.mjs';
import { startNotificationEmailWorker } from './notificationEmailOutbox.mjs';
const port=Number(process.env.PORT || 3000);
app.listen(port,'0.0.0.0',()=>{
  console.log(`MindTrack MySQL API running on port ${port}`);
  startNotificationEmailWorker();
  startAccountRejectionEmailWorker();
  startAccountApprovalEmailWorker();
  startScheduleReminderWorker();
});
