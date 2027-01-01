const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const AdmZip = require(path.join(process.cwd(),'node_modules/adm-zip'));
const [dataDir, archive, version, archiveSha] = process.argv.slice(2);
if (!dataDir || !archive || !/^\d+\.\d+\.\d+$/.test(version || '') || !/^[0-9a-f]{64}$/.test(archiveSha || '')) throw Error('Usage: node installer.cjs DATA_DIR ZIP VERSION SHA256');
const root = path.join(dataDir,'capability-packages');
const registry = path.join(root,'installed.json');
const bytes = fs.readFileSync(archive);
const hash = b => crypto.createHash('sha256').update(b).digest('hex');
if (hash(bytes) !== archiveSha) throw Error('Wrong archive hash');
const zip = new AdmZip(bytes);
const manifest = JSON.parse(zip.readAsText('manifest.json'));
if (manifest.id !== 'conversation-calls' || manifest.version !== version) throw Error('Wrong package');
const expected = ['agents.json','client.js','server.mjs'];
const entries = zip.getEntries();
if (entries.length !== 4 || manifest.files.length !== expected.length || !expected.every(n => manifest.files.some(f => f.path === n))) throw Error('Unexpected file list');
const verified = manifest.files.map(f => {
  const e = zip.getEntry(f.path);
  if (!e || e.isDirectory || ((e.attr >>> 16) & 0o170000) === 0o120000) throw Error('Unsafe file');
  const b=e.getData();
  if(b.length!==f.bytes || hash(b)!==f.sha256) throw Error('Wrong file hash: '+f.path);
  return [f.path,b];
});
const installed=JSON.parse(fs.readFileSync(registry,'utf8'));
if(installed.schemaVersion!==1 || !Array.isArray(installed.packages)) throw Error('Unexpected registry');
const dest=path.join(root,'versions',manifest.id,manifest.version);
const exists=fs.existsSync(dest);
if (exists) {
  const existingManifest=fs.readFileSync(path.join(dest,'manifest.json'),'utf8');
  if(JSON.stringify(JSON.parse(existingManifest))!==JSON.stringify(manifest) || !verified.every(([name,b])=>hash(fs.readFileSync(path.join(dest,name)))===hash(b))) throw Error('Existing version differs; no changes made');
} else {
  const staging=fs.mkdtempSync(path.join(root,'.calls-test-'));
  try {
    fs.writeFileSync(path.join(staging,'manifest.json'),JSON.stringify(manifest,null,2),{mode:0o600});
    for (const [name,b] of verified) fs.writeFileSync(path.join(staging,name),b,{mode:0o600});
    fs.mkdirSync(path.dirname(dest),{recursive:true});
    fs.renameSync(staging,dest);
  } finally { if(fs.existsSync(staging))fs.rmSync(staging,{recursive:true}); }
}
const stamp=Date.now();
fs.copyFileSync(registry,registry+'.calls-backup-'+stamp);
const row={id:manifest.id,version:manifest.version,manifest,installedAt:new Date().toISOString(),status:'active',error:null,readiness:'pending',readinessError:null,legacy:false};
installed.packages=installed.packages.filter(p=>p.id!==manifest.id).concat(row);
const tmp=registry+'.calls-tmp-'+stamp;
fs.writeFileSync(tmp,JSON.stringify(installed,null,2)+'\n',{mode:0o600});
fs.renameSync(tmp,registry);
console.log(`Installed Calls ${version}. Other package records were preserved; backup:`,registry+'.calls-backup-'+stamp);
