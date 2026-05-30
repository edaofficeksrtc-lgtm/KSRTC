const fs = require('fs');
let code = fs.readFileSync('src/App.tsx', 'utf8');

code = code.replace(
  'const allPendingIncoming = employees.filter((e) => {',
  'const allPendingIncoming = useMemo(() => employees.filter((e) => {'
).replace(
  'return currentUser?.allowedUnits\n      ?.map((u) => u.toLowerCase().trim())\n      ?.includes(cleanTarget);\n  });',
  'return currentUser?.allowedUnits\n      ?.map((u) => u.toLowerCase().trim())\n      ?.includes(cleanTarget);\n  }), [employees, currentUser]);'
);

code = code.replace(
  'const allPendingOutgoing = employees.filter((e) => {',
  'const allPendingOutgoing = useMemo(() => employees.filter((e) => {'
).replace(
  'return currentUser?.allowedUnits\n      ?.map((u) => u.toLowerCase().trim())\n      ?.includes(cleanCurrent);\n  });',
  'return currentUser?.allowedUnits\n      ?.map((u) => u.toLowerCase().trim())\n      ?.includes(cleanCurrent);\n  }), [employees, currentUser]);'
);

fs.writeFileSync('src/App.tsx', code);
console.log('Memoized pending');
