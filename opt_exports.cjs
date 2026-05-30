const fs = require('fs');

let code = fs.readFileSync('src/App.tsx', 'utf8');

const targets = [
  'eligibleTransfersData',
  'waExportData',
  'ldExportData',
  'odExportData',
  'badaliExportData',
  'deceasedExportData',
  'categoriesExportData',
  'retirementExportData'
];

for (let name of targets) {
  const lineStart = `const ${name} = `;
  if (code.includes(lineStart)) {
    code = code.replace(
      new RegExp(`const ${name} = (([\\s\\S]*?))(?=\\n\\s*const )`), 
      (match, g1) => {
        // Find the boundary manually to be safer
        return `const ${name} = useMemo(() => ${g1}, [filteredEmployees, deceasedEmployees, categories]);\n  `
      }
    )
  }
}

// better regex for wrapping:
function wrapExportData(code, name) {
  const match = code.match(new RegExp(`const ${name} =[\\s\\S]*?(?=\\n\\s*(const|let|return|if) )`));
  if (match) {
    let deps = '[filteredEmployees]';
    if (name === 'deceasedExportData') deps = '[deceasedEmployees]';
    if (name === 'categoriesExportData') deps = '[categories]';
    if (code.includes(`useMemo(() => ${match[0]}`)) return code; // already memoized
    code = code.replace(match[0], `const ${name} = useMemo(() => {\n  return ${match[0].replace(`const ${name} = `, '')};\n}, ${deps});\n`);
  }
  return code;
}

for (let t of targets) {
  code = wrapExportData(code, t);
}

fs.writeFileSync('src/App.tsx', code);
console.log('Memoized exports');
