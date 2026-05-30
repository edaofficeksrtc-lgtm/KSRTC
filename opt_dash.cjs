const fs = require('fs');

let code = fs.readFileSync('src/App.tsx', 'utf8');

const anchorStart = `const dashboardTableDataRaw = processedUnits`;
const anchorEnd = `const overallDiff = displayActualAcrossAll - displaySanctionedAcrossAll;`;

const startIdx = code.indexOf(anchorStart);
const endIdx = code.indexOf(anchorEnd) + anchorEnd.length;

if (startIdx !== -1 && endIdx > startIdx) {
  const block = code.substring(startIdx, endIdx);
  // change `const ` to `let ` mostly, wait no, just return it from useMemo
  let modifiedBlock = block.replace(/const /g, 'let ');
  
  // however some are functions `const handleDashboardSort` is AFTER. 
  // wait, `getDashboardSortValue` is inside. It's fine to be `let`.
  
  let injection = `const { dashboardTableDataRaw, dashboardTableDataFiltered, dashboardTableData, displayActualAcrossAll, displaySanctionedAcrossAll, displayWaCount, overallDiff } = useMemo(() => {
    ${modifiedBlock}
    
    return { dashboardTableDataRaw, dashboardTableDataFiltered, dashboardTableData, displayActualAcrossAll, displaySanctionedAcrossAll, displayWaCount, overallDiff };
  }, [processedUnits, categories, processedEmployees, filterUnit, filterCategory, searchQuery, dashboardSort, strengthTab]);
  `;
  
  code = code.substring(0, startIdx) + injection + code.substring(endIdx);
  fs.writeFileSync('src/App.tsx', code);
  console.log('Memoized dashboard computations');
} else {
  console.log('Could not find dashboard computing blocks');
}
