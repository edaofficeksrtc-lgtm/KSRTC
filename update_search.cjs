const fs = require('fs');
let code = fs.readFileSync('src/App.tsx', 'utf8');

code = code.replace(/\[([^\]]*?)searchQuery([^\]]*?)\]/g, (match, p1, p2) => {
  if (match.includes("setSearchQuery")) return match;
  return `[${p1}deferredSearchQuery${p2}]`;
});

code = code.replace(/searchQuery\.trim\(\)/g, "deferredSearchQuery.trim()");
code = code.replace(/searchQuery\.toLowerCase\(\)/g, "deferredSearchQuery.toLowerCase()");

fs.writeFileSync('src/App.tsx', code);
