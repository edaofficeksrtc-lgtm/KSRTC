const fs = require('fs');
let code = fs.readFileSync('src/App.tsx', 'utf8');

// 1. replace {idx + 1} with correctly scoped idx.
code = code.replace(/\{idx \+ 1\}/g, (match, offset, str) => {
    const substr = str.substring(0, offset);
    let match2 = substr.match(/handleTableSort\("([^"]+)"/g);
    if (!match2) match2 = substr.match(/renderPagination\("([^"]+)"/g);
    if (!match2) match2 = substr.match(/dashboardTableData/g);
    
    if (match2) {
      const lastMatch = match2[match2.length - 1];
      if (lastMatch === "dashboardTableData") return match;
      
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
code = code.split(
    `"wa",\n                            "workArrangementToDate",\n                            "asc",\n                          ).map((emp, idx) => {`
).join(
    `"wa",\n                            "workArrangementToDate",\n                            "asc",\n                          ).slice((getPage('wa') - 1) * ITEMS_PER_PAGE, getPage('wa') * ITEMS_PER_PAGE).map((emp, idx) => {`
);

code = code.split(
    `"od",\n                            "name",\n                            "asc",\n                          ).map((emp, idx) => (`
).join(
    `"od",\n                            "name",\n                            "asc",\n                          ).slice((getPage('od') - 1) * ITEMS_PER_PAGE, getPage('od') * ITEMS_PER_PAGE).map((emp, idx) => (`
);

code = code.split(
    `"badali",\n                            "name",\n                            "asc",\n                          ).map((emp, idx) => (`
).join(
    `"badali",\n                            "name",\n                            "asc",\n                          ).slice((getPage('badali') - 1) * ITEMS_PER_PAGE, getPage('badali') * ITEMS_PER_PAGE).map((emp, idx) => (`
);

code = code.split(
    `"deceased",\n                            "name",\n                            "asc",\n                          ).map((emp, idx) => (`
).join(
    `"deceased",\n                            "name",\n                            "asc",\n                          ).slice((getPage('deceased') - 1) * ITEMS_PER_PAGE, getPage('deceased') * ITEMS_PER_PAGE).map((emp, idx) => (`
);

// Top pagination
code = code.split(
    `                  </SelectContent>\n                        </Select>\n                      </div>\n                    </div>\n                    <Table>`
).join(
    `                  </SelectContent>\n                        </Select>\n                      </div>\n                    </div>\n                    {renderPagination("employees", filteredEmployees.length)}\n                    <Table>`
);

code = code.split(
    `title="Export List"\n                      />\n                    </div>\n                  </CardHeader>\n                  <CardContent>\n                    <div className="border rounded-md">\n                      <Table>`
).join(
    `title="Export List"\n                      />\n                    </div>\n                  </CardHeader>\n                  <CardContent>\n                    {renderPagination("transfers", filteredEmployees.filter((e) => e.isEligible).length)}\n                    <div className="border rounded-md">\n                      <Table>`
);

code = code.split(
    `title="Export List"\n                        />\n                      </div>\n                    </div>\n                  </CardHeader>\n                  <CardContent>\n                    <div className="border rounded-md">\n                      <Table>`
).join(
    `title="Export List"\n                        />\n                      </div>\n                    </div>\n                  </CardHeader>\n                  <CardContent>\n                    {renderPagination("wa", filteredEmployees.filter((e) => e.workArrangementUnit).length)}\n                    <div className="border rounded-md">\n                      <Table>`
);

code = code.split( // od
    `filename="od_employees"\n                        title="Export List"\n                      />\n                    </div>\n                  </CardHeader>\n                  <CardContent>\n                    <div className="border rounded-md">\n                      <Table>`
).join(
    `filename="od_employees"\n                        title="Export List"\n                      />\n                    </div>\n                  </CardHeader>\n                  <CardContent>\n                    {renderPagination("od", filteredEmployees.filter((e) => e.workingAs).length)}\n                    <div className="border rounded-md">\n                      <Table>`
);

code = code.split( // badali
    `filename="badali_employees"\n                        title="Export List"\n                      />\n                    </div>\n                  </CardHeader>\n                  <CardContent>\n                    <div className="border rounded-md">\n                      <Table>`
).join(
    `filename="badali_employees"\n                        title="Export List"\n                      />\n                    </div>\n                  </CardHeader>\n                  <CardContent>\n                    {renderPagination("badali", filteredEmployees.filter((e) => e.isBadali).length)}\n                    <div className="border rounded-md">\n                      <Table>`
);

code = code.split( // deceased
    `filename="deceased_employees"\n                        title="Export List"\n                      />\n                    </div>\n                  </CardHeader>\n                  <CardContent>\n                    <div className="border rounded-md">\n                      <Table>`
).join(
    `filename="deceased_employees"\n                        title="Export List"\n                      />\n                    </div>\n                  </CardHeader>\n                  <CardContent>\n                    {renderPagination("deceased", deceasedEmployees.length)}\n                    <div className="border rounded-md">\n                      <Table>`
);

code = code.split( // ld
    `title="Export List"\n                      />\n                    </div>\n                  </CardHeader>\n                  <CardContent>\n                    <div className="border rounded-md mt-4">\n                      <Table>`
).join(
    `title="Export List"\n                      />\n                    </div>\n                  </CardHeader>\n                  <CardContent>\n                    {renderPagination("ld", filteredEmployees.filter((e) => e.lightDutyAs).length)}\n                    <div className="border rounded-md mt-4">\n                      <Table>`
);

code = code.split( // retirement
    ` filename="upcoming_retirements"\n                        title="Export List"\n                      />\n                    </div>\n                  </CardHeader>\n                  <CardContent>\n                    <div className="border rounded-md">\n                      <Table>`
).join(
    ` filename="upcoming_retirements"\n                        title="Export List"\n                      />\n                    </div>\n                  </CardHeader>\n                  <CardContent>\n                    {renderPagination("retirement", filteredEmployees.map((e) => getRetirementDate(e.dob, e.dateOfEntryInService, e.isBadali)).filter((date) => date !== null).length)}\n                    <div className="border rounded-md">\n                      <Table>`
);

// history
code = code.split(
    ` filename="system_audit_logs"\n                        title="Export List"\n                      />\n                    </div>\n                  </CardHeader>\n                  <CardContent>\n                    <div className="border rounded-md">\n                      <Table>`
).join(
    ` filename="system_audit_logs"\n                        title="Export List"\n                      />\n                    </div>\n                  </CardHeader>\n                  <CardContent>\n                    {renderPagination("history", filteredHistory.length)}\n                    <div className="border rounded-md">\n                      <Table>`
);


// Bottom pagination fixes
code = code.split(
    `</Table>\n                    </div>\n                  </CardContent>\n                </Card>\n              </TabsContent>\n\n              <TabsContent value="ld" className="space-y-4">`
).join(
    `</Table>\n                    {renderPagination("wa", filteredEmployees.filter((e) => e.workArrangementUnit).length)}\n                    </div>\n                  </CardContent>\n                </Card>\n              </TabsContent>\n\n              <TabsContent value="ld" className="space-y-4">`
);

code = code.split(
    `</Table>\n                    </div>\n                  </CardContent>\n                </Card>\n              </TabsContent>\n\n              <TabsContent value="badali" className="space-y-4">`
).join(
    `</Table>\n                    {renderPagination("od", filteredEmployees.filter((e) => e.workingAs).length)}\n                    </div>\n                  </CardContent>\n                </Card>\n              </TabsContent>\n\n              <TabsContent value="badali" className="space-y-4">`
);

code = code.split(
    `</Table>\n                    </div>\n                  </CardContent>\n                </Card>\n              </TabsContent>\n\n              <TabsContent value="deceased" className="space-y-4">`
).join(
    `</Table>\n                    {renderPagination("badali", filteredEmployees.filter((e) => e.isBadali).length)}\n                    </div>\n                  </CardContent>\n                </Card>\n              </TabsContent>\n\n              <TabsContent value="deceased" className="space-y-4">`
);

code = code.split(
    `</Table>\n                    </div>\n                  </CardContent>\n                </Card>\n              </TabsContent>\n\n              <TabsContent value="categories" className="space-y-4">`
).join(
    `</Table>\n                    {renderPagination("deceased", deceasedEmployees.length)}\n                    </div>\n                  </CardContent>\n                </Card>\n              </TabsContent>\n\n              <TabsContent value="categories" className="space-y-4">`
);

fs.writeFileSync('src/App.tsx', code);
console.log('Update Complete.');
