const fs = require('fs');

let code = fs.readFileSync('src/App.tsx', 'utf8');

code = code.replace(
  'alert("Failed to generate PDF document.");',
  'alert("Failed to generate PDF document: " + (e?.message || e));'
);

fs.writeFileSync('src/App.tsx', code);
console.log('Added error message to pdf failure alert');
