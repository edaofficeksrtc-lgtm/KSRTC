const fs = require('fs');
let code = fs.readFileSync('src/App.tsx', 'utf8');

code = code.replace(
`  const eligibleTransfersData = useMemo(() => {
  return useMemo(() => filteredEmployees
    .filter((e) => e.isEligible)
    .map((emp) => ({
      Employee: \`\${emp.name} (\${emp.penNumber || "N/A"})\`,
      Category: emp.category,
      "Current Unit": emp.currentUnit,
      Months: emp.monthsInCurrentUnit,
      "Home Unit": emp.homeUnit,
      "Distance (km)": emp.distanceToHome,
    }));, [filteredEmployees, deceasedEmployees, categories]);;
}, [filteredEmployees]);`,
`  const eligibleTransfersData = useMemo(() => {
    return filteredEmployees
      .filter((e) => e.isEligible)
      .map((emp) => ({
        Employee: \`\${emp.name} (\${emp.penNumber || "N/A"})\`,
        Category: emp.category,
        "Current Unit": emp.currentUnit,
        Months: emp.monthsInCurrentUnit,
        "Home Unit": emp.homeUnit,
        "Distance (km)": emp.distanceToHome,
      }));
  }, [filteredEmployees]);`
);


fs.writeFileSync('src/App.tsx', code);
