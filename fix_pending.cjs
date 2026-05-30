const fs = require('fs');
let code = fs.readFileSync('src/App.tsx', 'utf8');

const regexInflowOutflow = /const inflow = employees\.filter\([^;]+;\s*const outflow = employees\.filter\([^;]+;/;
// Let's just memoize `allPendingIncoming`, `allPendingOutgoing`
code = code.replace(
  /const allPendingIncoming = employees\.filter\(\(e\) => {[\s\S]*?\}\);/m,
  "const allPendingIncoming = useMemo(() => employees.filter((e) => { $& return false; }).filter(Boolean), [employees]);"
);

fs.writeFileSync('src/App.tsx', code);
