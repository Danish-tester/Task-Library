import 'dotenv/config';
import { AccessStore, getStorePath } from '../server/accessStore.ts';

function printHelp() {
  console.log(`
The Library — Private Beta Access CLI
Store: ${getStorePath()}

Commands:
  create "<label>"        Create a new tester invite code (shown once)
  list                    List all invite codes and status
  revoke <id-or-label>    Revoke a code and end its active sessions
  usage                   Show today's global & per-tester usage
  reset-today             Reset today's rate-limit counters
`);
}

const [, , command, ...rest] = process.argv;
const store = new AccessStore();

switch (command) {
  case 'create': {
    const label = rest.join(' ').trim();
    if (!label) {
      console.error('Usage: create "<label>"');
      process.exit(1);
    }
    const { record, plaintextCode } = store.createInviteCode(label);
    console.log('');
    console.log('Created tester invite code (copy now — shown only once):');
    console.log(`  Label : ${record.label}`);
    console.log(`  ID    : ${record.id}`);
    console.log(`  Code  : ${plaintextCode}`);
    console.log('');
    break;
  }
  case 'list': {
    const codes = store.listInviteCodes();
    if (codes.length === 0) {
      console.log('No invite codes created yet.');
      break;
    }
    for (const c of codes) {
      const status = c.revoked ? 'REVOKED' : 'ACTIVE ';
      console.log(
        `[${status}] ${c.id}  | ${c.label.padEnd(20)} | text=${c.totalText} voice=${c.totalVoice} | last=${c.lastUsedAt ?? 'never'}`,
      );
    }
    break;
  }
  case 'revoke': {
    const target = rest.join(' ').trim();
    if (!target) {
      console.error('Usage: revoke <id-or-label>');
      process.exit(1);
    }
    const revoked = store.revokeInviteCode(target);
    if (!revoked) {
      console.error(`No invite code found matching "${target}".`);
      process.exit(1);
    }
    console.log(`Revoked "${revoked.label}" (${revoked.id}) and invalidated its sessions.`);
    break;
  }
  case 'usage': {
    const summary = store.getUsageSummary();
    console.log(`\nUsage Summary (${summary.dateUtc} UTC)`);
    console.log(
      `Global today : text ${summary.globalToday.text}/${summary.limits.globalDayText} | voice ${summary.globalToday.voice}/${summary.limits.globalDayVoice}`,
    );
    console.log(`Active sessions: ${summary.activeSessions}`);
    console.log('\nTesters:');
    if (summary.testers.length === 0) {
      console.log('  (none yet)');
    } else {
      for (const t of summary.testers) {
        const tag = t.revoked ? 'REVOKED' : 'ACTIVE ';
        console.log(
          `  [${tag}] ${t.label.padEnd(18)} | today text ${t.todayText}/${summary.limits.perDayText}, voice ${t.todayVoice}/${summary.limits.perDayVoice} | total ${t.totalText}t/${t.totalVoice}v`,
        );
      }
    }
    console.log('');
    break;
  }
  case 'reset-today': {
    store.resetTodayCounters();
    console.log('Reset today’s text, voice, and per-minute counters.');
    break;
  }
  default:
    printHelp();
    break;
}
