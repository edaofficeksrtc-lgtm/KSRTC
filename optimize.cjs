const fs = require('fs');

let code = fs.readFileSync('src/App.tsx', 'utf8');

if (!code.includes('useMemo')) {
  code = code.replace(
      'import React, { useState, useEffect } from "react";',
      'import React, { useState, useEffect, useMemo } from "react";'
  );
  if (!code.includes('useMemo')) {
      code = code.replace(
          'import { useState, useEffect } from "react";',
          'import { useState, useEffect, useMemo } from "react";'
      );
  }
}

// 1. filteredEmployees
// We replace the filtering body to be wrapped in useMemo

const filteredEmployeesRegex = /const filteredEmployees = employees\.filter\(\(emp\) => \{[\s\S]*?\n  \}\);/
const matchedFE = code.match(filteredEmployeesRegex);

if (matchedFE) {
  const replacementFE = matchedFE[0].replace(
      'const filteredEmployees = employees.filter((emp) => {',
      'const filteredEmployees = useMemo(() => employees.filter((emp) => {'
  ).replace(
      /  \}\);$/,
      '  }), [employees, filterCategory, filterUnit, filterBadaliStatus, filterEligibility, searchQuery, filterTransferDuration, filterStatus, currentUser]);'
  );
  code = code.replace(matchedFE[0], replacementFE);
}

// 2. filteredEmployeesData
const filteredEmployeesDataRegex = /const filteredEmployeesData = filteredEmployees\.map\(\(e\) => \(\{[\s\S]*?\n  \}\)\);/
const matchedFED = code.match(filteredEmployeesDataRegex);
if (matchedFED) {
  const replacementFED = matchedFED[0].replace(
      'const filteredEmployeesData = filteredEmployees.map((e) => ({',
      'const filteredEmployeesData = useMemo(() => filteredEmployees.map((e) => ({'
  ).replace(
      /  \}\)\);$/,
      '  })), [filteredEmployees]);'
  );
  code = code.replace(matchedFED[0], replacementFED);
}

// 3. processedUnits
const calculateDashboardDataRegex = /const dashboardTableDataRaw = [\s\S]*?const displayWaCount = [^\n]*\n/

// Actually dashboard calculations take lots of cycles. Let's find dashboard computations.
const chunkMatch = code.match(/const dashboardTableDataRaw = processUnitsForDashboard\(\)[\s\S]*?const displayWaCount = dashboardTableData\.reduce[^\n]*\}\, 0\);/);
if (chunkMatch) {
  code = code.replace(chunkMatch[0], `
  const { dashboardTableDataRaw, dashboardTableDataFiltered, dashboardTableData, displayActualAcrossAll, displaySanctionedAcrossAll, displayWaCount } = useMemo(() => {
    ${chunkMatch[0].replace(/const /g, 'let ')}
    return { dashboardTableDataRaw, dashboardTableDataFiltered, dashboardTableData, displayActualAcrossAll, displaySanctionedAcrossAll, displayWaCount };
  }, [units, employees, categories, dashboardFilterUnit, dashboardSort]);
  `.replace(/let let/g, 'let'));
} else {
  // Try another pattern
  const chunkMatch2 = code.match(/const dashboardTableDataRaw = processUnitsForDashboard[^\n]*\n[\s\S]*?const displayWaCount = dashboardTableData\.reduce[^\n]*\n      return acc \+ \(unitRow\.waCount \|\| 0\);\n    \}, 0\);/);
  if (chunkMatch2) {
    code = code.replace(chunkMatch2[0], `
    const { dashboardTableDataRaw, dashboardTableDataFiltered, dashboardTableData, displayActualAcrossAll, displaySanctionedAcrossAll, displayWaCount } = useMemo(() => {
      ${chunkMatch2[0].replace(/const /g, 'let ')}
      return { dashboardTableDataRaw, dashboardTableDataFiltered, dashboardTableData, displayActualAcrossAll, displaySanctionedAcrossAll, displayWaCount };
    }, [processedUnits, dashboardFilterUnit, dashboardSort]);
    `.replace(/let let/g, 'let'));
  }
}

// 4. filteredHistory
const filteredHistoryRegex = /const filteredHistory = history\.filter\(\(h\) => \{[\s\S]*?\n  \}\);/
const matchedFH = code.match(filteredHistoryRegex);
if (matchedFH) {
  const replacementFH = matchedFH[0].replace(
      'const filteredHistory = history.filter((h) => {',
      'const filteredHistory = useMemo(() => history.filter((h) => {'
  ).replace(
      /  \}\);$/,
      '  }), [history, logFilterAction, logFilterUnit, logSearchQuery]);'
  );
  code = code.replace(matchedFH[0], replacementFH);
}


fs.writeFileSync('src/App.tsx', code);
console.log('Memoization applied!');
