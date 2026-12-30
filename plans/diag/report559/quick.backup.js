// Runs whole groups of ui.js alone, without walking through the rest of the file: node tools/qa/quick.js G558 [G515 ...] (the const names of the groups)
// Each group = the lines from its const to the next group's; the setup and the shared helpers come first. Writes no report. ONLY / NAME work as in ui.js.
// For quick checks while working; the full QA stays run-parallel.js.
const fs = require('fs'), path = require('path'), src = fs.readFileSync(__dirname + '/ui.js', 'utf8').replace(/\r\n/g, '\n').split('\n');
const heads = src.map((l, i) => [(l.match(/^  const (G\w*) = '/) || [])[1], i]).filter(x => x[0]), first = src.findIndex(l => l.startsWith('  // ---------- الرئيسية والفهرس')), last = src.findIndex(l => l.includes("await check('عام', 'مفيش أخطاء JavaScript"));
const want = process.argv.slice(2), parts = want.map(g => { const k = heads.findIndex(h => h[0] === g); if (k < 0) throw new Error('no group ' + g); return [heads[k][1], k + 1 < heads.length ? heads[k + 1][1] : last]; }).sort((a, b) => a[0] - b[0]);
const inside = i => parts.some(r => i >= r[0] && i < r[1]), HELP = ['hzKeep', 'hzBack', 'dAgo', 'G556', 'K556', 'save556', 'back556', 'clear556', 'mic557', 'wd557', 'say557', 'BAR557', 'cut557', 'back557', 'log557', 'sum557', 'dlg557', 'pick557'];
const help = src.filter((l, i) => !inside(i) && HELP.some(h => l.startsWith('  const ' + h + ' = '))), lib = src.findIndex(l => l.startsWith('  const lib556 = '));
if (lib > 0 && !inside(lib)) { let e = lib; while (!/\}; \}\);$/.test(src[e])) e++; help.push(...src.slice(lib, e + 1)); }
const mush = src.findIndex(l => l.startsWith('  const mush557 = '));   // the mushaf test of 67:1-5 with the fake mic: a helper of several lines
if (mush > 0 && !inside(mush)) help.push(...src.slice(mush, src.findIndex((l, i) => i > mush && l.startsWith('    finally')) + 1));
const end = src.findIndex((l, i) => i > last && l.includes("console.log('TOTAL'"));
const code = src.slice(0, first).concat(help, ...parts.map(r => src.slice(r[0], r[1])), src.slice(last, end + 1), '})();').join('\n');
const f = path.join(__dirname, '_quick' + process.pid + '.js'); fs.writeFileSync(f, code);
process.on('exit', () => { try { fs.unlinkSync(f); } catch (e) {} }); require(f);
