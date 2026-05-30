const fs = require('fs');

let code = fs.readFileSync('src/App.tsx', 'utf8');

const startStr = 'const sortedEmployees = useMemo';
const endStr = 'const sortedHistory = useMemo(() => getSortedData(\n                            filteredHistory,\n                            "history",\n                            "createdAt",\n                            "desc"\n                          ), [filteredHistory, tableSorts.history]);';

const blockStart = code.indexOf(startStr);
const blockEnd = code.indexOf(endStr) + endStr.length;

if (blockStart !== -1 && blockEnd > blockStart) {
  const block = code.substring(blockStart, blockEnd);
  
  // Remove block from its current location
  code = code.substring(0, blockStart) + code.substring(blockEnd);
  
  const mainReturnRegex = /return \(\s*<div className="min-h-screen bg-background/m;
  
  if (mainReturnRegex.test(code)) {
    code = code.replace(mainReturnRegex, match => block + '\n\n  ' + match);
    console.log("Fixed hook placement");
  } else {
    console.log("Could not find main return");
  }
} else {
  console.log("Could not find block");
}

fs.writeFileSync('src/App.tsx', code);
