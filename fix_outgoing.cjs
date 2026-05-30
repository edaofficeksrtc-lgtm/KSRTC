const fs = require('fs');

let code = fs.readFileSync('src/App.tsx', 'utf8');

code = code.replace(
`  const allPendingOutgoing = useMemo(() => employees.filter((e) => {
    if (!e.pendingTransfer) return false;
    if (currentUser?.role === "admin") return true;
    if (currentUser?.allowedUnits?.includes("*")) return true;
    const cleanOld = e.pendingTransfer.oldUnit?.toLowerCase()?.trim();
    return currentUser?.allowedUnits
      ?.map((u) => u.toLowerCase().trim())
      ?.includes(cleanOld);
  });`,
`  const allPendingOutgoing = useMemo(() => employees.filter((e) => {
    if (!e.pendingTransfer) return false;
    if (currentUser?.role === "admin") return true;
    if (currentUser?.allowedUnits?.includes("*")) return true;
    const cleanOld = e.pendingTransfer.oldUnit?.toLowerCase()?.trim();
    return currentUser?.allowedUnits
      ?.map((u) => u.toLowerCase().trim())
      ?.includes(cleanOld);
  }), [employees, currentUser]);`
);
fs.writeFileSync('src/App.tsx', code);
