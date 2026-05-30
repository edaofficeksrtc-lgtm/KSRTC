const fs = require('fs');

let code = fs.readFileSync('src/App.tsx', 'utf8');

// 1. replace {idx + 1} with {(getPage('...key...') - 1) * ITEMS_PER_PAGE + idx + 1}
code = code.replace(/\{idx \+ 1\}/g, (match, offset, str) => {
    const substr = str.substring(0, offset);
    let match2 = substr.match(/handleTableSort\("([^"]+)"/g);
    if (!match2) match2 = substr.match(/renderPagination\("([^"]+)"/g);
    if (!match2) match2 = substr.match(/dashboardTableData/g); // skip dashboard table if needed
    
    if (match2) {
      const lastMatch = match2[match2.length - 1];
      if (lastMatch === "dashboardTableData") return match; // skip home dashboard
      
      const matchExtract = lastMatch.match(/"([^"]+)"/);
      if (matchExtract) {
        let key = matchExtract[1];
        if (key === 'categories') return match;
        return `{(getPage('${key}') - 1) * ITEMS_PER_PAGE + idx + 1}`;
      }
    }
    return match;
});

// 2. add .slice pagination logic for `wa`, `od`, `badali`, `deceased`

function addSlice(searchStr, replacement) {
   code = code.replace(searchStr, replacement);
}

addSlice(
    `"wa",
                            "workArrangementToDate",
                            "asc",
                          ).map((emp, idx) => {`,
    `"wa",
                            "workArrangementToDate",
                            "asc",
                          ).slice((getPage('wa') - 1) * ITEMS_PER_PAGE, getPage('wa') * ITEMS_PER_PAGE).map((emp, idx) => {`
);

addSlice(
    `"od",
                            "name",
                            "asc",
                          ).map((emp, idx) => (`,
    `"od",
                            "name",
                            "asc",
                          ).slice((getPage('od') - 1) * ITEMS_PER_PAGE, getPage('od') * ITEMS_PER_PAGE).map((emp, idx) => (`
);

addSlice(
    `"badali",
                            "name",
                            "asc",
                          ).map((emp, idx) => (`,
    `"badali",
                            "name",
                            "asc",
                          ).slice((getPage('badali') - 1) * ITEMS_PER_PAGE, getPage('badali') * ITEMS_PER_PAGE).map((emp, idx) => (`
);

addSlice(
    `"deceased",
                            "name",
                            "asc"
                          ).map((emp, idx) => (`,
    `"deceased",
                            "name",
                            "asc",
                          ).slice((getPage('deceased') - 1) * ITEMS_PER_PAGE, getPage('deceased') * ITEMS_PER_PAGE).map((emp, idx) => (`
);

// Actually deceased is:
// "deceased", "name", "asc").map... Oh wait, in deceased it might be different, let's use replace with regex for deceased.

code = code.replace(
    /"deceased",\s*"name",\s*"asc",*\s*\)\.map\(\(emp, idx\) => \(/,
    `"deceased",\n                            "name",\n                            "asc",\n                          ).slice((getPage('deceased') - 1) * ITEMS_PER_PAGE, getPage('deceased') * ITEMS_PER_PAGE).map((emp, idx) => (`
);

// 3. Add Top Pagination for each tab.
// I can just replace `                     </div>\n                    </div>\n                    <Table>` with `... {renderPagination("employees", filteredEmployees.length)} ...`

code = code.replace(
    `</SelectContent>
                        </Select>
                      </div>
                    </div>
                    <Table>`,
    `</SelectContent>
                        </Select>
                      </div>
                    </div>
                    {renderPagination("employees", filteredEmployees.length)}
                    <Table>`
);

code = code.replace(
    `title="Export List"
                      />
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="border rounded-md">
                      <Table>`,
    `title="Export List"
                      />
                    </div>
                  </CardHeader>
                  <CardContent>
                    {renderPagination("transfers", filteredEmployees.filter((e) => e.isEligible).length)}
                    <div className="border rounded-md">
                      <Table>`
);

code = code.replace(
    `title="Export List"
                        />
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="border rounded-md">
                      <Table>`,
    `title="Export List"
                        />
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent>
                    {renderPagination("wa", filteredEmployees.filter((e) => e.workArrangementUnit).length)}
                    <div className="border rounded-md">
                      <Table>`
);

code = code.replace(
    `title="Export List"
                      />
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="border rounded-md">
                      <Table>`,
    `title="Export List"
                      />
                    </div>
                  </CardHeader>
                  <CardContent>
                    {renderPagination("ld", filteredEmployees.filter((e) => e.lightDutyAs).length)}
                    <div className="border rounded-md mt-4">
                      <Table>`
);

// Od
code = code.replace(
    `<CardDescription>
                          Employees marked as Working As (OD)
                        </CardDescription>
                      </div>
                      <ExportOptions
                        data={filteredEmployees.filter((e) => e.workingAs)}
                        filename="od_employees"
                        title="Export List"
                      />
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="border rounded-md">
                      <Table>`,
    `<CardDescription>
                          Employees marked as Working As (OD)
                        </CardDescription>
                      </div>
                      <ExportOptions
                        data={filteredEmployees.filter((e) => e.workingAs)}
                        filename="od_employees"
                        title="Export List"
                      />
                    </div>
                  </CardHeader>
                  <CardContent>
                    {renderPagination("od", filteredEmployees.filter((e) => e.workingAs).length)}
                    <div className="border rounded-md">
                      <Table>`
);

// Badali
code = code.replace(
    `<CardDescription>
                          Employees marked as Badali (Temporary/Substitute)
                        </CardDescription>
                      </div>
                      <ExportOptions
                        data={filteredEmployees.filter((e) => e.isBadali)}
                        filename="badali_employees"
                        title="Export List"
                      />
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="border rounded-md">
                      <Table>`,
    `<CardDescription>
                          Employees marked as Badali (Temporary/Substitute)
                        </CardDescription>
                      </div>
                      <ExportOptions
                        data={filteredEmployees.filter((e) => e.isBadali)}
                        filename="badali_employees"
                        title="Export List"
                      />
                    </div>
                  </CardHeader>
                  <CardContent>
                    {renderPagination("badali", filteredEmployees.filter((e) => e.isBadali).length)}
                    <div className="border rounded-md">
                      <Table>`
);

// deceased
code = code.replace(
    `<CardDescription>
                          Records of employees marked as deceased.
                        </CardDescription>
                      </div>
                      <ExportOptions
                        data={deceasedEmployees}
                        filename="deceased_employees"
                        title="Export List"
                      />
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="border rounded-md">
                      <Table>`,
    `<CardDescription>
                          Records of employees marked as deceased.
                        </CardDescription>
                      </div>
                      <ExportOptions
                        data={deceasedEmployees}
                        filename="deceased_employees"
                        title="Export List"
                      />
                    </div>
                  </CardHeader>
                  <CardContent>
                    {renderPagination("deceased", deceasedEmployees.length)}
                    <div className="border rounded-md">
                      <Table>`
);


// retirement
code = code.replace(
    `<CardDescription>
                          Upcoming retirements based on Date of Birth.
                        </CardDescription>
                      </div>
                      <ExportOptions
                        data={filteredEmployees.map((e) => ({
                          ...e,
                          "Retirement Date": getRetirementDate(
                            e.dob,
                            e.dateOfEntryInService,
                            e.isBadali,
                          )?.toLocaleDateString(),
                        }))}
                        filename="upcoming_retirements"
                        title="Export List"
                      />
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="border rounded-md">
                      <Table>`,
    `<CardDescription>
                          Upcoming retirements based on Date of Birth.
                        </CardDescription>
                      </div>
                      <ExportOptions
                        data={filteredEmployees.map((e) => ({
                          ...e,
                          "Retirement Date": getRetirementDate(
                            e.dob,
                            e.dateOfEntryInService,
                            e.isBadali,
                          )?.toLocaleDateString(),
                        }))}
                        filename="upcoming_retirements"
                        title="Export List"
                      />
                    </div>
                  </CardHeader>
                  <CardContent>
                    {renderPagination("retirement", filteredEmployees.map((e) => getRetirementDate(e.dob, e.dateOfEntryInService, e.isBadali)).filter((date) => date !== null).length)}
                    <div className="border rounded-md mt-4">
                      <Table>`
);

// history
code = code.replace(
    `<CardDescription>
                          Comprehensive log of all edits, transfers, and updates
                          across the system.
                        </CardDescription>
                      </div>
                      <ExportOptions
                        data={filteredHistory.map((h) => ({
                          Date: новыеDate(h.createdAt).toLocaleDateString(),
                          // ... wait I'll just match the tail
` // I should use regex for this

);

// Let's use regex for history
code = code.replace(
    /<\/CardDescription>\s*<\/div>\s*<ExportOptions[\s\S]*?title="Export List"\s*\/>\s*<\/div>\s*<\/CardHeader>\s*<CardContent>\s*<div className="border rounded-md">\s*<Table>/,
    match => \`</CardDescription></div><ExportOptions \` + match.split('<ExportOptions')[1].split('<CardContent>')[0] + \`<CardContent>{renderPagination("history", filteredHistory.length)}<div className="border rounded-md"><Table>\`
);



// bottom pagination for missing ones: wa, od, badali, deceased. Also added the length var

// wa
code = code.replace(
    \`</Table>
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="ld" className="space-y-4">\`,
    \`</Table>
                      {renderPagination("wa", filteredEmployees.filter((e) => e.workArrangementUnit).length)}
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="ld" className="space-y-4">\`
);

// od
code = code.replace(
    \`</Table>
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="badali" className="space-y-4">\`,
    \`</Table>
                      {renderPagination("od", filteredEmployees.filter((e) => e.workingAs).length)}
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="badali" className="space-y-4">\`
);


// badali
// wait, I also have "deceased" instead of "badali"
code = code.replace(
    \`</Table>
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="deceased" className="space-y-4">\`,
    \`</Table>
                      {renderPagination("badali", filteredEmployees.filter((e) => e.isBadali).length)}
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="deceased" className="space-y-4">\`
);

// deceased
code = code.replace(
    \`</Table>
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="categories" className="space-y-4">\`,
    \`</Table>
                      {renderPagination("deceased", deceasedEmployees.length)}
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="categories" className="space-y-4">\`
);

fs.writeFileSync('src/App.tsx', code);
console.log("SUCCESS!");
