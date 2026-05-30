const fs = require('fs');

let code = fs.readFileSync('src/App.tsx', 'utf8');

if (!code.includes('useDeferredValue')) {
  code = code.replace(
    'import React, { useState, useEffect, useMemo } from "react";',
    'import React, { useState, useEffect, useMemo, useDeferredValue } from "react";'
  );
}

// apply useDeferredValue
code = code.replace(
  'const [reportSearchQuery, setReportSearchQuery] = useState<string>("");',
  'const [reportSearchQuery, setReportSearchQuery] = useState<string>("");\n  const deferredReportSearchQuery = useDeferredValue(reportSearchQuery);'
);

// replace usage in matched
code = code.replace(
  /const trimmed = reportSearchQuery\.trim\(\)\.toLowerCase\(\);/g,
  'const trimmed = deferredReportSearchQuery.trim().toLowerCase();'
);


fs.writeFileSync('src/App.tsx', code);
console.log('Use deferred value for report query');
