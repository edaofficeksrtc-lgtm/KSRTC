const fs = require('fs');

let code = fs.readFileSync('src/App.tsx', 'utf8');

// The exported data blocks have been double-wrapped or mangled into:
// `}));, [filteredEmployees, deceasedEmployees, categories]);;\n  }, [filteredEmployees]);`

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
  // Let's just fix the trailing syntax errors like: 
  // `}));, [filteredEmployees, deceasedEmployees, categories]);;\n  }, [filteredEmployees]);`
  
  code = code.replace(
    /\}\)\);\s*,\s*\[[\w\s,]+\]\);\s*;\s*\},\s*\[[\w\s,]+\]\);/g,
    '})));'
  );

  code = code.replace(
    /\}\)\);\s*,\s*\[[\w\s,]+\]\);\s*;/g,
    '}));'
  );
  
  code = code.replace(
    /\}\)\)\s*,\s*\[[\w\s,]+\]\);\s*;/g,
    '}));'
  );
}

// wait, I also need to make sure the syntax `const xyz = useMemo(() => { return ...` is closed properly.
// In the current file it is:
// const eligibleTransfersData = useMemo(() => {
//   return useMemo(() => filteredEmployees
//    ...
//    }));, [filteredEmployees, deceasedEmployees, categories]);;
// }, [filteredEmployees]);

// Oh wow. So my regex loop inside opt_exports.cjs actually ran TWICE over everything.
// First loop: `new RegExp('const ${name} = (([\\s\\S]*?))(?=\\n\\s*const )')` replaced it with `useMemo(() => ...)`
// Second loop: `wrapExportData()` wrapped it AGAIN.
