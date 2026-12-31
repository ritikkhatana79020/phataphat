// Look after the leaderboard.  npm run admin -- list | rename <id> <new name> | hide <id> | show <id>
import { DatabaseSync } from 'node:sqlite';
import { existsSync } from 'node:fs';
const file = process.env.DB_PATH || 'data/phataphat.db', [cmd = 'list', id = '', ...rest] = process.argv.slice(2);
if (!existsSync(file)) { console.error(`No game data at ${file}`); process.exit(1); }
const db = new DatabaseSync(file); db.exec('PRAGMA busy_timeout=3000');
const one = () => { const u = id.length >= 6 ? db.prepare('SELECT id, name FROM users WHERE substr(id,1,?)=?').all(id.length, id) : []; if (u.length !== 1) { console.error('Give the id shown by "list" (at least 6 characters).'); process.exit(1); } return u[0]; };
if (cmd === 'list') console.table(db.prepare("SELECT substr(u.id,1,8) id, u.name, COUNT(o.id) deliveries, COALESCE(SUM(o.doc->>'$.pay.total'),0) payout, u.hidden FROM users u LEFT JOIN orders o ON o.rider=u.id AND o.state='delivered' WHERE u.name<>'' GROUP BY u.id ORDER BY payout DESC LIMIT 50").all());
else if (cmd === 'rename' && rest.length) { const u = one(); db.prepare('UPDATE users SET name=? WHERE id=?').run(rest.join(' ').slice(0, 24), u.id); console.log(`${u.name} is now ${rest.join(' ').slice(0, 24)}`); }
else if (cmd === 'hide' || cmd === 'show') { const u = one(); db.prepare('UPDATE users SET hidden=? WHERE id=?').run(+(cmd === 'hide'), u.id); console.log(`${u.name} is ${cmd === 'hide' ? 'off' : 'back on'} the leaderboard`); }
else { console.error('Use: list | rename <id> <new name> | hide <id> | show <id>'); process.exit(1); }
