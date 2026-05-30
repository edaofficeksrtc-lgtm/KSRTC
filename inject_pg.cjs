const fs = require('fs');

const file = 'src/App.tsx';
let code = fs.readFileSync(file, 'utf8');

const tables = [
  { val: "employees", lenExpr: "filteredEmployees.length" },
  { val: "transfers", lenExpr: "filteredEmployees.filter((e) => e.isEligible).length" },
  { val: "wa", lenExpr: "filteredEmployees.filter((e) => e.workArrangementUnit).length" },
  { val: "ld", lenExpr: "filteredEmployees.filter((e) => e.lightDutyAs).length" },
  { val: "od", lenExpr: "filteredEmployees.filter((e) => e.workingAs).length" },
  { val: "badali", lenExpr: "filteredEmployees.filter((e) => e.isBadali).length" },
  { val: "deceased", lenExpr: "deceasedEmployees.filter((e) => (filterCategory === 'all' || e.category === filterCategory) && (filterUnit === 'all' || e.currentUnit === filterUnit) && (filterEligibility === 'all' || (filterEligibility === 'eligible' ? e.isEligible : !e.isEligible)) && (filterBadaliStatus === 'all' || (filterBadaliStatus === 'badali' ? e.isBadali : !e.isBadali)) && (filterStatus === 'all' || (filterStatus === 'working' && !e.workingAs) || (filterStatus === 'od' && e.workingAs)) && (searchQuery.trim() === '' || e.name.toLowerCase().includes(searchQuery.toLowerCase()) || (e.penNumber && e.penNumber.toLowerCase().includes(searchQuery.toLowerCase()))) && (filterTransferDuration === 'all' || (e.monthsInCurrentUnit !== undefined && e.monthsInCurrentUnit >= parseInt(filterTransferDuration)))).length" },
  { val: "retirement", lenExpr: "filteredEmployees.map((e) => getRetirementDate(e.dob, e.dateOfEntryInService, e.isBadali)).filter(Boolean).length" },
  { val: "history", lenExpr: "filteredHistory.length" },
  // categories has no pagination
];

// First, strip out all existing `{renderPagination(` to avoid duplicates. We only keep the function definition.
code = code.replace(/\{renderPagination\([^}]+\}\n?/g, '');

for (const t of tables) {
  const startTag = `<TabsContent value="${t.val}"`;
  const nextTabIdx = code.indexOf('<TabsContent value="', code.indexOf(startTag) + 10);
  const endIdx = nextTabIdx === -1 ? code.indexOf('<TabsContent value="reports"') : nextTabIdx;
  
  if (code.indexOf(startTag) !== -1) {
      let block = code.substring(code.indexOf(startTag), endIdx);
      
      // Inject before `<div className="border rounded-md` or similar where <Table> sits
      // Usually there's a card content.
      block = block.replace(
        /(<CardContent[^>]*>\s*)(<div className="border[^>]*>\s*<Table>)/, 
        `$1{renderPagination("${t.val}", ${t.lenExpr})}\n                    $2`
      );
      
      // Inject after `</Table>\n                    </div>`
      block = block.replace(
        /(<\/Table>\s*<\/div>)/, 
        `$1\n                    {renderPagination("${t.val}", ${t.lenExpr})}`
      );
      
      code = code.substring(0, code.indexOf(startTag)) + block + code.substring(endIdx);
  }
}

fs.writeFileSync(file, code);
console.log("Pagination injected cleanly!");
