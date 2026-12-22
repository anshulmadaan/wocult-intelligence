// Offline preparation only. Apply the create-only commit with the Firebase CLI
// operator identity after verifying the deployed staging rules and empty collections.
import { accessWrite } from '../worker/src/newsBriefAutomation.js';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export const initialUsers = [
  ['Anshul Madaan','anmadaan@gmail.com','admin','active'],
  ['Divya Madaan','divya.madaan@gmail.com','staff','active'],
  ['Poorvi Arya','poorvi.arya23@gmail.com','staff','revoked'],
];

export function migration(project) {
  const root = 'projects/'+project+'/databases/(default)/documents/';
  const actorName = 'Legacy migration';
  const writes = initialUsers.flatMap(([name,email,role,status]) => [
    accessWrite(root+'staff_access/'+email, {
      name,email,role,status,accessGrantedAt:null,lastChangedByName:actorName,lastChangedByEmail:null,
    }, ['migratedAt','lastChangedAt'], {exists:false}),
    accessWrite(root+'staff_access_audit/legacy_'+email, {
      targetEmail:email,targetName:name,action:'legacy_migration',previousRole:null,newRole:role,
      previousStatus:null,newStatus:status,actorName,actorEmail:null,actorUid:null,
    }, ['createdAt'], {exists:false}),
  ]);
  return {writes};
}

// Only the exact initial snapshot may resume a cutover. Never repair drift
// by replaying old grants, recreating events or restoring an earlier ruleset.
export function migrationState(project, documents) {
  if (!documents.length) return 'empty';
  const {writes} = migration(project);
  const byName = new Map(documents.map(d=>[d.name,d]));
  if (documents.length !== writes.length || byName.size !== writes.length) throw Error('Unexpected registry size');
  const times = new Set();
  for (const {update,updateTransforms} of writes) {
    const fields = byName.get(update.name)?.fields;
    if (!fields || Object.keys(fields).length !== Object.keys(update.fields).length + updateTransforms.length)
      throw Error('Incomplete migration record');
    for (const [key,value] of Object.entries(update.fields)) {
      if (JSON.stringify(fields[key]) !== JSON.stringify(value)) throw Error('Registry or event mismatch');
    }
    for (const {fieldPath} of updateTransforms) {
      const time = fields[fieldPath]?.timestampValue;
      if (!Number.isFinite(Date.parse(time))) throw Error('Missing server timestamp');
      times.add(time);
    }
  }
  if (times.size !== 1) throw Error('Expected one atomic migration');
  return 'verified';
}

export function nextStep(firestore, storage, state) {
  if (firestore === 'baseline' && storage === 'baseline' && state === 'empty') return 'stage';
  if (firestore === 'staged' && storage === 'baseline' && state === 'empty') return 'seed';
  if (firestore === 'staged' && storage === 'baseline' && state === 'verified') return 'firestore';
  if (firestore === 'final' && storage === 'baseline' && state === 'verified') return 'storage';
  if (firestore === 'final' && storage === 'final' && state === 'verified') return 'complete';
  throw Error('Unexpected cutover state. Do not roll back or reseed.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv[2] === '--stage') {
    const source = execFileSync('git',['show','456e54c:firestore.rules'],{encoding:'utf8'});
    const marker = 'collection != "comments"';
    if (source.split(marker).length !== 2) throw Error('Unexpected baseline');
    process.stdout.write(source.replace(marker,'collection != "staff_access" && collection != "staff_access_audit" && '+marker));
  } else console.log(JSON.stringify(migration('wocult-tasks'),null,2));
}
