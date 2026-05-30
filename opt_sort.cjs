const fs = require('fs');
let code = fs.readFileSync('src/App.tsx', 'utf8');

const regex = /{getSortedData\([\s\S]*?\)\.slice/g;
// actually, some don't have .slice, so:
// /{getSortedData\([\s\S]*?\)\.(map|slice)/g

// Instead of doing it with regex which might be brittle, I can just find exactly the strings and replace.

const sorts = [
  {
    varName: 'sortedEmployees',
    deps: '[filteredEmployees, tableSorts.employees]',
    content: `getSortedData(
                          filteredEmployees,
                          "employees",
                          "name",
                          "asc",
                        )`
  },
  {
    varName: 'sortedTransfers',
    deps: '[filteredEmployees, tableSorts.transfers]',
    content: `getSortedData(
                            filteredEmployees.filter((e) => e.isEligible),
                            "transfers",
                            "monthsInCurrentUnit",
                            "desc",
                          )`
  },
  {
    varName: 'sortedWa',
    deps: '[filteredEmployees, tableSorts.wa]',
    content: `getSortedData(
                            filteredEmployees.filter(
                              (e) => e.workArrangementUnit,
                            ),
                            "wa",
                            "workArrangementToDate",
                            "asc",
                          )`
  },
  {
    varName: 'sortedLd',
    deps: '[filteredEmployees, tableSorts.ld]',
    content: `getSortedData(
                            filteredEmployees.filter((e) => e.lightDutyAs),
                            "ld",
                            "name",
                            "asc",
                          )`
  },
  {
    varName: 'sortedOd',
    deps: '[filteredEmployees, tableSorts.od]',
    content: `getSortedData(
                            filteredEmployees.filter((e) => e.workingAs),
                            "od",
                            "name",
                            "asc",
                          )`
  },
  {
    varName: 'sortedBadali',
    deps: '[filteredEmployees, tableSorts.badali]',
    content: `getSortedData(
                            filteredEmployees.filter((e) => e.isBadali),
                            "badali",
                            "name",
                            "asc",
                          )`
  },
  {
    varName: 'sortedDeceased',
    deps: '[deceasedEmployees, filterCategory, filterUnit, filterEligibility, filterStatus, filterBadaliStatus, filterTransferDuration, searchQuery, tableSorts.deceased]',
    content: `getSortedData(
                            deceasedEmployees.filter(
                              (e) =>
                                (filterCategory === "all" ||
                                  e.category === filterCategory) &&
                                (filterUnit === "all" ||
                                  e.currentUnit === filterUnit) &&
                                (filterEligibility === "all" ||
                                  (filterEligibility === "eligible"
                                    ? e.isEligible
                                    : !e.isEligible)) &&
                                (filterBadaliStatus === "all" ||
                                  (filterBadaliStatus === "badali"
                                    ? e.isBadali
                                    : !e.isBadali)) &&
                                (filterStatus === "all" ||
                                  (filterStatus === "working" && !e.workingAs) ||
                                  (filterStatus === "od" && e.workingAs)) &&
                                (searchQuery.trim() === "" ||
                                  e.name
                                    .toLowerCase()
                                    .includes(searchQuery.toLowerCase()) ||
                                  (e.penNumber &&
                                    e.penNumber
                                      .toLowerCase()
                                      .includes(searchQuery.toLowerCase()))) &&
                                (filterTransferDuration === "all" ||
                                  (e.monthsInCurrentUnit !== undefined &&
                                    e.monthsInCurrentUnit >=
                                      parseInt(filterTransferDuration))),
                            ),
                            "deceased",
                            "name",
                            "asc",
                          )`
  },
  {
    varName: 'sortedCategories',
    deps: '[categories, Object.keys(processedUnits).length, tableSorts.categories]',
    content: `getSortedData(
                              categories.map((c) => {
                                let totalS = 0;
                                units.forEach((u) => {
                                  if (u.sanctionedStrength?.[c.name])
                                    totalS += u.sanctionedStrength[c.name];
                                });
                                let totalA = 0;
                                employees.forEach((e) => {
                                  if (e.category === c.name && !e.isDeleted)
                                    totalA++;
                                });
                                return {
                                  category: c.name,
                                  s: totalS,
                                  a: totalA,
                                  v: totalA - totalS,
                                };
                              }),
                              "categories",
                              "category",
                              "asc",
                            )`
  },
  {
    varName: 'sortedRetirement',
    deps: '[filteredEmployees, tableSorts.retirement]',
    content: `getSortedData(
                            filteredEmployees
                              .map((e) => ({
                                emp: e,
                                date: getRetirementDate(
                                  e.dob,
                                  e.dateOfEntryInService,
                                  e.isBadali,
                                ),
                              }))
                              .filter((e) => e.date !== null),
                            "retirement",
                            "date",
                            "asc",
                          )`
  },
  {
    varName: 'sortedHistory',
    deps: '[filteredHistory, tableSorts.history]',
    content: `getSortedData(
                            filteredHistory,
                            "history",
                            "createdAt",
                            "desc"
                          )`
  }
];

let declarations = '';
for (let sort of sorts) {
  // Replace in code
  code = code.replace(`{${sort.content}`, `{${sort.varName}`);
  declarations += `const ${sort.varName} = useMemo(() => ${sort.content}, ${sort.deps});\n  `;
}

// Inject declarations right before return
// Find the `return (\n    <div className="min-h-screen bg-slate-50 font-sans">` or similar
const returnRegex = /return \(\s*<div className="min-h-screen/m;
code = code.replace(returnRegex, match => declarations + '\n  ' + match);

fs.writeFileSync('src/App.tsx', code);
console.log('Optimized getSortedData rendering');
