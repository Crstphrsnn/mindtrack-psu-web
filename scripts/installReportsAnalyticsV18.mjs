import { readFile, writeFile, rename, unlink } from 'node:fs/promises';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const action = process.argv.includes('--install') ? 'install' : process.argv.includes('--check') ? 'check' : '';
if (!action) { console.error('Use --check or --install'); process.exitCode = 2; }
else {
  const serverPath = join(root, 'server', 'app.js');
  const clientPath = join(root, 'src', 'App.jsx');
  const routePath = join(root, 'server', 'reportsAnalyticsV18.route.txt');
  try {
    const [originalServer, originalClient, route] = await Promise.all([
      readFile(serverPath, 'utf8'), readFile(clientPath, 'utf8'), readFile(routePath, 'utf8')
    ]);
    const apiAnchor = "app.post('/api/docs/query',async(req,res,next)=>{";
    const securityImport = "import { permitted, requireAccess, approved, admin, COLLECTIONS } from './security.js';";
    const apiImport = "import { buildReportAnalyticsV18 } from './reportAnalyticsV18.mjs';";
    const originalAppImport = 'import { useReportsAnalytics } from "./hooks/useReportsAnalytics";';
    const v18AppImport = 'import { useReportsAnalytics } from "./hooks/useReportsAnalyticsV18";';
    const errors = [];
    const installedServer = originalServer.includes('MINDTRACK_REPORTS_ANALYTICS_V18');
    const installedClient = originalClient.includes(v18AppImport);
    if (!installedServer && originalServer.split(apiAnchor).length !== 2) errors.push('server/app.js API query anchor changed or duplicated');
    if (!originalServer.includes(securityImport)) errors.push('server/app.js security import anchor changed');
    if (!installedClient && originalClient.split(originalAppImport).length !== 2) errors.push('src/App.jsx Reports hook import changed or duplicated');
    if (!route.includes("app.get('/api/reports/analytics', requireSession")) errors.push('report route snippet missing');
    if (installedServer !== installedClient) errors.push('Partial v18 installation detected: inspect files before continuing');
    if (errors.length) {
      for (const error of errors) console.error('INCOMPATIBLE:', error);
      console.error('No source files modified.');
      process.exitCode = 1;
    } else if (installedServer) {
      console.log('ALREADY_INSTALLED: v18 reports API and hook import are present. No changes made.');
    } else {
      const nextServer = originalServer.replace(securityImport, securityImport + '\n' + apiImport)
        .replace(apiAnchor, route + apiAnchor);
      const nextClient = originalClient.replace(originalAppImport, v18AppImport);
      if (action === 'check') {
        console.log('Compatible: authenticated aggregate analytics v18 can be installed.');
        console.log('No source files modified.');
      } else {
        // Write temp files first; refuse overwriting existing temp paths.
        const changes = [[serverPath,nextServer],[clientPath,nextClient]];
        const temps = [];
        try {
          for (const [path, content] of changes) {
            const temp = `${path}.v18-install-${process.pid}.tmp`;
            await writeFile(temp, content, { flag: 'wx' });
            temps.push([path, temp]);
          }
          for (const [path, temp] of temps) await rename(temp,path);
          console.log('INSTALLED: server/app.js and src/App.jsx updated.');
          console.log('No database records or role permissions changed. Run targeted tests, npm test, and npm run build before deployment.');
        } finally {
          for (const [,temp] of temps) await unlink(temp).catch(() => {});
        }
      }
    }
  } catch(err) {
    console.error('Unable to check/install:', err.message);
    console.error('No intentional source overwrite performed.');
    process.exitCode = 1;
  }
}
