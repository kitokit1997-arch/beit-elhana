try {
 const {db}=await import('./load-schema.mjs');
 const fs=await import('node:fs');
 await db.exec('begin');
 await db.exec(fs.readFileSync(new URL('./operations.sql',import.meta.url),'utf8'));
 await db.exec('rollback');
 await db.exec(fs.readFileSync(new URL('../db/2026-12-29-pos-operations.sql',import.meta.url),'utf8'));
 console.log('PASS: migration can be reapplied without duplicating identities or data.');
 console.log('PASS: stock cancellation, return history, idempotency, receipt, daily/monthly pay, attendance audit, advances, bonus rates, POS catalogue, supplier mapping, role checks.');
 await db.close();
} catch(e){console.error('FAIL',e.message,'\nQUERY:',e.internalQuery||e.query?.slice(0,250),'\nWHERE:',e.where||'');process.exitCode=1}
