const fs = require('fs');

const file = 'src/App.tsx';
let code = fs.readFileSync(file, 'utf8');

const tables = [
  { val: "employees", tabVal: "employees", lenExpr: "filteredEmployees.length" },
  { val: "transfers", tabVal: "transfers", lenExpr: "filteredEmployees.filter((e) => e.isEligible).length" },
  { val: "wa", tabVal: "work-arrangements", lenExpr: "filteredEmployees.filter((e) => e.workArrangementUnit).length" },
  { val: "ld", tabVal: "light-duty", lenExpr: "filteredEmployees.filter((e) => e.lightDutyAs).length" },
  { val: "od", tabVal: "other-duty", lenExpr: "filteredEmployees.filter((e) => e.workingAs).length" },
  { val: "badali", tabVal: "badali", lenExpr: "filteredEmployees.filter((e) => e.isBadali).length" },
  { val: "deceased", tabVal: "deceased", lenExpr: "deceasedEmployees.filter((e) => (filterCategory === 'all' || e.category === filterCategory) && (filterUnit === 'all' || e.currentUnit === filterUnit) && (filterEligibility === 'all' || (filterEligibility === 'eligible' ? e.isEligible : !e.isEligible)) && (filterBadaliStatus === 'all' || (filterBadaliStatus === 'badali' ? e.isBadali : !e.isBadali)) && (filterStatus === 'all' || (filterStatus === 'working' && !e.workingAs) || (filterStatus === 'od' && e.workingAs)) && (searchQuery.trim() === '' || e.name.toLowerCase().includes(searchQuery.toLowerCase()) || (e.penNumber && e.penNumber.toLowerCase().includes(searchQuery.toLowerCase()))) && (filterTransferDuration === 'all' || (e.monthsInCurrentUnit !== undefined && e.monthsInCurrentUnit >= parseInt(filterTransferDuration)))).length" },
  { val: "analytics", tabVal: "analytics", lenExpr: "categories.length" }, 
  { val: "retirement", tabVal: "retirement", lenExpr: "filteredEmployees.map((e) => getRetirementDate(e.dob, e.dateOfEntryInService, e.isBadali)).filter(Boolean).length" },
  { val: "history", tabVal: "history", lenExpr: "filteredHistory.length" },
];

code = code.replace(/\{renderPagination\([^}]+\}\n?/g, '');

for (const t of tables) {
  const startTag = `<TabsContent value="${t.tabVal}"`;
  const startIdx = code.indexOf(startTag);
  if (startIdx === -1) {
    console.log("Could not find tab: " + t.tabVal);
    continue;
  }

  let nextTabIdx = code.indexOf('<TabsContent value="', startIdx + 10);
  let endIdx = nextTabIdx === -1 ? code.length : nextTabIdx;
  
  let block = code.substring(startIdx, endIdx);
  
  block = block.replace(
    /<Table>/, 
    `{renderPagination("${t.val}", ${t.lenExpr})}\n                    <Table>`
  );
  
  // Inject after </Table> </div> </CardContent>
  // Sometimes it's </Table> </div> </div> </CardContent>
  // Let's just do </Table>
  // and replace the LAST </Table> in the block
  const lastTableIdx = block.lastIndexOf('</Table>');
  if (lastTableIdx !== -1) {
    block = block.substring(0, lastTableIdx) + 
            `</Table>\n                    {renderPagination("${t.val}", ${t.lenExpr})}` + 
            block.substring(lastTableIdx + 8);
  }
  
  code = code.substring(0, startIdx) + block + code.substring(endIdx);
}

fs.writeFileSync(file, code);
console.log("Fixed pagination!");
