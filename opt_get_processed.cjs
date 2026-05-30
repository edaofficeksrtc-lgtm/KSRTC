const fs = require('fs');

let code = fs.readFileSync('src/App.tsx', 'utf8');

const regex = /const getProcessedUnitsAndEmployees = \(\) => \{[\s\S]*?const { processedUnits, processedEmployees } = getProcessedUnitsAndEmployees\(\);/m;
const match = code.match(regex);
if (match) {
  code = code.replace(match[0], `
  const { processedUnits, processedEmployees } = useMemo(() => {
    ${match[0].replace('const { processedUnits, processedEmployees } = getProcessedUnitsAndEmployees();', 'return getProcessedUnitsAndEmployees();')}
  }, [units, employees, collapseOperatingCentres]);
  `);
  
  fs.writeFileSync('src/App.tsx', code);
  console.log('Memoized processed units');
} else {
  console.log('Could not match getProcessedUnitsAndEmployees');
}
